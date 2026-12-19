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
        var catalog = RoomDefinitions.Catalog;

        for (int i = 0; i < catalog.Length; i++)
        {
            var spec = catalog[i];
            if (GameManager.Instance != null)
            {
                GameManager.Instance.SwitchRoom(spec.id, showIntro: false);
                GameManager.Instance.DismissRoomIntro();
            }
            if (RoomManager.Instance != null) RoomManager.Instance.SetNight(false);
            if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.ApplyDefaultOverview(instant: true);
            yield return new WaitForSecondsRealtime(0.45f);

            string num = (i + 1).ToString("D2");
            yield return Snap($"{num}_room_{spec.id}.png");
            dump.rooms.Add(CollectRoomTelemetry(spec.id));

            if (spec.id == "xmas_duplex" || spec.id == "bruno" || spec.id == "ivan")
            {
                RoomManager.Instance?.SetNight(true);
                yield return new WaitForSecondsRealtime(0.45f);
                yield return Snap($"{num}b_room_{spec.id}_night.png");
                RoomManager.Instance?.SetNight(false);
                yield return new WaitForSecondsRealtime(0.25f);
            }
        }

        // Return to xmas_duplex for UI panels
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
