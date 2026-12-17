using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

// Renders the Purr Mew Cafe Sakura Courtyard + 4 Rigged Cats scene from multiple angles to PNG for visual QA.
public static class CaptureSample
{
    static void Shoot(Camera cam, int w, int h, string path)
    {
        var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
        rt.antiAliasing = 4;
        cam.targetTexture = rt;
        cam.Render();
        RenderTexture.active = rt;
        var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
        tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
        tex.Apply();
        cam.targetTexture = null;
        RenderTexture.active = null;
        File.WriteAllBytes(path, tex.EncodeToPNG());
        Object.DestroyImmediate(rt);
        Object.DestroyImmediate(tex);
        Debug.Log("[CaptureSample] wrote " + path);
    }

    public static void Run()
    {
        EditorSceneManager.OpenScene("Assets/Scenes/Sample.unity", OpenSceneMode.Single);
        var cam = Camera.main;
        var orbit = cam.GetComponent<OrbitCameraTouch>();
        string dir = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "Preview"));
        Directory.CreateDirectory(dir);

        Vector3 target = orbit != null ? orbit.defaultTarget : new Vector3(-0.2f, 1.2f, 0.4f);
        Vector3 portraitPos = orbit != null ? orbit.defaultPortraitPos : new Vector3(18.5f, 16.5f, 18.5f);
        Vector3 landscapePos = orbit != null ? orbit.defaultLandscapePos : new Vector3(14.0f, 12.5f, 14.0f);

        // 1. Mobile Portrait Overview
        cam.transform.position = portraitPos;
        cam.transform.LookAt(target);
        Shoot(cam, 540, 960, Path.Combine(dir, "editor_scene_portrait.png"));

        // 2. Landscape Overview
        cam.transform.position = landscapePos;
        cam.transform.LookAt(target);
        Shoot(cam, 1280, 720, Path.Combine(dir, "editor_scene_landscape.png"));

        // 3. Close-up of all 4 cats showing HD faces and 12,000 velvet fur blades
        cam.transform.position = new Vector3(3.1f, 1.85f, 5.2f);
        cam.transform.LookAt(new Vector3(0.0f, 0.55f, 1.05f));
        Shoot(cam, 1280, 720, Path.Combine(dir, "editor_cats_group.png"));

        // 4. Tight portrait close-up on Qiqi & Naiyou faces
        cam.transform.position = new Vector3(1.5f, 1.15f, 4.1f);
        cam.transform.LookAt(new Vector3(-0.15f, 0.55f, 1.65f));
        Shoot(cam, 1280, 720, Path.Combine(dir, "editor_cats_closeup.png"));

        // Restore camera to landscape overview
        cam.transform.position = landscapePos;
        cam.transform.LookAt(target);

        EditorApplication.Exit(0);
    }
}
