using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

// 仅在命令行带 --qa-capture=<目录> 时生效：自动依次截取封面、耳机提示、11 套房间（含夜景）与各 UI 面板，
// 并输出 unity_win_telemetry.json 供与 Web 参考图 1:1 逐项比对。平时游玩零开销。
public class UnityQaCaptureRunner : MonoBehaviour
{
    static bool s_booted;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void CheckAutoLaunch()
    {
        if (s_booted) return;
        string dir = GetArgValue("--qa-capture");
        if (string.IsNullOrEmpty(dir)) return;
        s_booted = true;
        var go = new GameObject("UnityQaCaptureRunner");
        DontDestroyOnLoad(go);
        var runner = go.AddComponent<UnityQaCaptureRunner>();
        runner.outDir = dir;
    }

    static string GetArgValue(string prefix)
    {
        var args = Environment.GetCommandLineArgs();
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i].StartsWith(prefix + "=", StringComparison.OrdinalIgnoreCase))
                return args[i].Substring(prefix.Length + 1).Trim('"');
            if (string.Equals(args[i], prefix, StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                return args[i + 1].Trim('"');
        }
        return null;
    }

    string outDir;

    [Serializable]
    class RoomTelemetry
    {
        public string id;
        public string activeRoom;
        public Vector3 camPos;
        public Vector3 camForward;
        public float fov;
        public bool musicPlaying;
        public string musicTrack;
        public float musicVolume;
        public int decorCount;
        public string[] catLines;
    }

    [Serializable]
    class TelemetryDump
    {
        public string resolution;
        public List<RoomTelemetry> rooms = new List<RoomTelemetry>();
    }

    IEnumerator Start()
    {
        Directory.CreateDirectory(outDir);
        Application.runInBackground = true;
        // Always ensure clean pre-farewell state so QA verifies all 4 cats & 188 memories!
        FarewellFlow.Instance?.DebugReset();
        yield return new WaitForSecondsRealtime(0.8f);

        // 00: Cover screen
        yield return Snap("00_cover_land.png");

        // Trigger cover enter -> headphone tip -> enter game
        if (CoverScreen.Instance != null)
        {
            CoverScreen.Instance.QaAdvanceToHeadphoneTip();
            yield return new WaitForSecondsRealtime(0.35f);
            yield return Snap("00b_headphone_tip.png");
            CoverScreen.Instance.QaDismissInstant();
            yield return new WaitForSecondsRealtime(0.6f);
        }

        if (GameManager.Instance != null) GameManager.Instance.DismissRoomIntro();
        yield return new WaitForSecondsRealtime(0.4f);

        var dump = new TelemetryDump { resolution = Screen.width + "x" + Screen.height };
        bool quickPort = GetArgValue("--qa-quick") != null || Screen.height > Screen.width;
        var catalog = RoomDefinitions.Catalog;

        if (quickPort)
        {
            GameManager.Instance?.SwitchRoom("xmas_duplex", showIntro: false);
            GameManager.Instance?.DismissRoomIntro();
            OrbitCameraTouch.Instance?.ApplyDefaultOverview(instant: true);
            yield return new WaitForSecondsRealtime(0.45f);
            yield return Snap("01_room_xmas_duplex_port.png");

            // Focus coco in portrait to verify ModeBanner does not overlap Row 3
            if (RiggedCatController.AllCats.Count > 2 && OrbitCameraTouch.Instance != null)
                OrbitCameraTouch.Instance.followCat = RiggedCatController.AllCats[2];
            yield return new WaitForSecondsRealtime(0.45f);
            yield return Snap("01b_follow_coco_port.png");
            OrbitCameraTouch.Instance?.StopFollowCat();

            GameManager.Instance?.SwitchRoom("sakura", showIntro: false);
            GameManager.Instance?.DismissRoomIntro();
            OrbitCameraTouch.Instance?.ApplyDefaultOverview(instant: true);
            yield return new WaitForSecondsRealtime(0.45f);
            yield return Snap("05_room_sakura_port.png");

            FarewellFlow.Instance?.QaJumpToStep(FarewellFlow.Step.A2, finishTyping: true, clickedTags: 12);
            yield return new WaitForSecondsRealtime(0.35f);
            yield return Snap("21_fw_a2_port.png");
            FarewellFlow.Instance?.CancelFarewell();

            Debug.Log("[UnityQaCaptureRunner] Finished quick portrait capture to " + outDir);
            yield return new WaitForSecondsRealtime(0.2f);
            Application.Quit(0);
            yield break;
        }

        for (int i = 0; i < catalog.Length; i++)
        {
            var spec = catalog[i];
            if (GameManager.Instance != null)
            {
                GameManager.Instance.SwitchRoom(spec.id, showIntro: spec.id == "apt_kitchen");
                if (spec.id != "apt_kitchen") GameManager.Instance.DismissRoomIntro();
            }
            if (RoomManager.Instance != null) RoomManager.Instance.SetNight(false);
            if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.ApplyDefaultOverview(instant: true);
            yield return new WaitForSecondsRealtime(0.45f);

            string num = (i + 1).ToString("D2");
            yield return Snap($"{num}_room_{spec.id}.png");
            if (spec.id == "apt_kitchen") GameManager.Instance?.DismissRoomIntro();
            dump.rooms.Add(CollectRoomTelemetry(spec.id));

            if (spec.id == "xmas_duplex" || spec.id == "bruno" || spec.id == "sakura" || spec.id == "ivan")
            {
                RoomManager.Instance?.SetNight(true);
                RoomManager.Instance?.SnapSkyNightMix();
                yield return new WaitForSecondsRealtime(0.45f);
                yield return Snap($"{num}b_room_{spec.id}_night.png");
                RoomManager.Instance?.SetNight(false);
                RoomManager.Instance?.SnapSkyNightMix();
                yield return new WaitForSecondsRealtime(0.25f);
            }
        }

        // Verify Room 3 (bruno) photo wall starts at Page 5 ((3-1)*2 + 1) & bright colors!
        GameManager.Instance?.SwitchRoom("bruno", showIntro: false);
        GameManager.Instance?.DismissRoomIntro();
        OrbitCameraTouch.Instance?.ApplyDefaultOverview(instant: true);
        yield return new WaitForSecondsRealtime(0.35f);
        PhotoWallSystem.Instance?.EnterPhotoWallMode(true);
        yield return new WaitForSecondsRealtime(0.95f);
        yield return Snap("16b_bruno_photowall_page5.png");
        PhotoWallSystem.Instance?.ExitPhotoWallMode();
        yield return new WaitForSecondsRealtime(0.25f);

        // Sakura showcase: Outfits (bee, mcd, santa, royal_king) facing front-3/4 toward camera!
        GameManager.Instance?.SwitchRoom("sakura", showIntro: false);
        GameManager.Instance?.DismissRoomIntro();
        RoomManager.Instance?.SetNight(false);
        RoomManager.Instance?.SnapSkyNightMix();
        var cats = RiggedCatController.AllCats;
        string[] demoOutfits = { "bee", "mcd", "santa", "royal_king" };
        for (int c = 0; c < cats.Count && c < demoOutfits.Length; c++)
        {
            if (cats[c] == null) continue;
            CatOutfitSystem.Instance?.SetOutfit(cats[c], demoOutfits[c]);
            cats[c].autonomousAI = false;
            cats[c].transform.position = new Vector3(-1.35f + c * 0.90f, cats[c].transform.position.y, 0.55f);
            cats[c].SetMode(RiggedCatController.CatMode.Idle, 0f, silent: true);
            cats[c].transform.rotation = Quaternion.Euler(0f, 12.6f, 0f);
        }
        if (Camera.main != null && OrbitCameraTouch.Instance != null)
        {
            OrbitCameraTouch.Instance.enabled = false;
            Camera.main.transform.position = new Vector3(0.0f, 1.55f, 3.30f);
            Camera.main.transform.LookAt(new Vector3(0.0f, 0.36f, 0.55f));
        }
        yield return new WaitForSecondsRealtime(0.45f);
        yield return Snap("18_outfits_showcase.png");
        for (int c = 0; c < cats.Count; c++) if (cats[c] != null) cats[c].autonomousAI = true;

        // Props closeup (litter box in scoop mode w/ clumps & rings, scratch ball, food bowl, cat bed, beach ball)
        if (DecorSystem.Instance != null)
        {
            DecorSystem.Instance.SetScoopHighlight(true);
            foreach (var it in DecorSystem.Instance.Items)
            {
                if (it == null || it.root == null) continue;
                if (it.type == "litter_box")
                {
                    it.root.transform.position = new Vector3(-1.1f, it.root.transform.position.y, -0.35f);
                    DecorSystem.Instance.AddLitterClump(it);
                    DecorSystem.Instance.AddLitterClump(it);
                }
                else if (it.type == "scratch_ball") it.root.transform.position = new Vector3(-0.35f, it.root.transform.position.y, -0.35f);
                else if (it.type == "scratch_board") it.root.transform.position = new Vector3(0.42f, it.root.transform.position.y, -0.35f);
                else if (it.type == "food_bowl") it.root.transform.position = new Vector3(1.15f, it.root.transform.position.y, -0.35f);
                else if (it.type == "cat_bed") it.root.transform.position = new Vector3(0.0f, it.root.transform.position.y, -1.15f);
            }
        }
        if (ToyBallSystem.Instance != null)
        {
            var tbField = typeof(ToyBallSystem).GetField("ballTransform", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);
            var bt = tbField != null ? tbField.GetValue(ToyBallSystem.Instance) as Transform : null;
            if (bt != null) bt.position = new Vector3(-0.85f, 0.24f, -1.05f);
        }
        if (Camera.main != null)
        {
            Camera.main.transform.position = new Vector3(0.05f, 1.95f, 1.65f);
            Camera.main.transform.LookAt(new Vector3(0.0f, 0.20f, -0.60f));
        }
        yield return new WaitForSecondsRealtime(0.45f);
        yield return Snap("19_sculta_props_closeup.png");
        DecorSystem.Instance?.SetScoopHighlight(false);
        for (int c = 0; c < cats.Count; c++)
            if (cats[c] != null) CatOutfitSystem.Instance?.ClearOutfit(cats[c]);
        if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.enabled = true;

        // Return to xmas_duplex for UI panels + Farewell flow
        GameManager.Instance?.SwitchRoom("xmas_duplex", showIntro: false);
        GameManager.Instance?.DismissRoomIntro();
        OrbitCameraTouch.Instance?.ApplyDefaultOverview(instant: true);
        yield return new WaitForSecondsRealtime(0.45f);

        if (PurrMewHud.Instance != null)
        {
            PurrMewHud.Instance.QaShowPanel("personality");
            yield return new WaitForSecondsRealtime(0.25f);
            yield return Snap("12_ui_personality.png");

            PurrMewHud.Instance.QaShowPanel("outfit");
            yield return new WaitForSecondsRealtime(0.25f);
            yield return Snap("13_ui_outfit.png");

            PurrMewHud.Instance.QaShowPanel("decor");
            yield return new WaitForSecondsRealtime(0.25f);
            yield return Snap("14_ui_decor.png");

            PurrMewHud.Instance.QaShowPanel("music");
            yield return new WaitForSecondsRealtime(0.25f);
            yield return Snap("15_ui_music_settings.png");

            PurrMewHud.Instance.QaShowPanel("photowall");
            yield return new WaitForSecondsRealtime(0.85f);
            yield return Snap("16_ui_photo_wall.png");

            PurrMewHud.Instance.QaShowPanel("none");
            yield return new WaitForSecondsRealtime(0.25f);
        }

        // Farewell Flow full visual audit (Confirm, A2 60 peripheral tags, A2 mid-click golden Cancel, Progress, Epilogue)
        if (FarewellFlow.Instance != null)
        {
            FarewellFlow.Instance.QaJumpToStep(FarewellFlow.Step.Confirm, finishTyping: true);
            yield return new WaitForSecondsRealtime(0.35f);
            yield return Snap("20_fw_confirm.png");

            FarewellFlow.Instance.QaJumpToStep(FarewellFlow.Step.A2, finishTyping: true, clickedTags: 0);
            yield return new WaitForSecondsRealtime(0.45f);
            yield return Snap("21_fw_a2_60tags.png");

            FarewellFlow.Instance.QaJumpToStep(FarewellFlow.Step.A2, finishTyping: true, clickedTags: 48);
            yield return new WaitForSecondsRealtime(0.35f);
            yield return Snap("22_fw_a2_gold_cancel.png");

            FarewellFlow.Instance.QaJumpToStep(FarewellFlow.Step.Progress, finishTyping: true, clickedTags: 0, progressPct: 48f);
            yield return new WaitForSecondsRealtime(0.35f);
            yield return Snap("23_fw_progress_fullscreen.png");

            FarewellFlow.Instance.QaJumpToStep(FarewellFlow.Step.SuitcaseEpilogue, finishTyping: true);
            yield return new WaitForSecondsRealtime(0.35f);
            yield return Snap("24_fw_epilogue_fullscreen.png");

            // Reset farewell state cleanly so normal gameplay isn't stuck in post-farewell!
            FarewellFlow.Instance.DebugReset();
        }

        File.WriteAllText(Path.Combine(outDir, "unity_win_telemetry.json"), JsonUtility.ToJson(dump, true));
        Debug.Log("[UnityQaCaptureRunner] Finished capturing all screenshots to " + outDir);
        yield return new WaitForSecondsRealtime(0.2f);
        Application.Quit(0);
    }

    IEnumerator Snap(string filename)
    {
        yield return new WaitForEndOfFrame();
        string full = Path.Combine(outDir, filename);
        var tex = ScreenCapture.CaptureScreenshotAsTexture();
        if (tex != null)
        {
            File.WriteAllBytes(full, tex.EncodeToPNG());
            Destroy(tex);
        }
        Debug.Log("[UnityQaCaptureRunner] Saved " + filename);
    }

    RoomTelemetry CollectRoomTelemetry(string id)
    {
        var cam = Camera.main;
        var mm = MusicManager.Instance;
        var cats = RiggedCatController.AllCats;
        var lines = new List<string>();
        for (int i = 0; i < cats.Count; i++)
        {
            if (cats[i] == null) continue;
            var p = cats[i].transform.position;
            lines.Add($"{cats[i].catKey}:({p.x:F2},{p.y:F2},{p.z:F2}) scale={cats[i].transform.localScale.x:F2} mode={cats[i].mode}");
        }
        return new RoomTelemetry
        {
            id = id,
            activeRoom = RoomManager.Instance?.ActiveRoomId ?? "",
            camPos = cam != null ? cam.transform.position : Vector3.zero,
            camForward = cam != null ? cam.transform.forward : Vector3.forward,
            fov = cam != null ? cam.fieldOfView : 0f,
            musicPlaying = mm != null && mm.IsActuallyPlaying,
            musicTrack = mm != null ? mm.CurrentTrackTitle : "",
            musicVolume = mm != null ? mm.CurrentOutputVolume : 0f,
            decorCount = DecorSystem.Instance != null ? DecorSystem.Instance.Items.Count : 0,
            catLines = lines.ToArray()
        };
    }
}
