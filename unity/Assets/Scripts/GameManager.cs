using System;
using UnityEngine;

// 呼噜喵语馆（Purr Mew Cafe）总控引导器：
// 启动流程 1:1 对齐 Web 版：四态封面页 → 佩戴耳机提示 → 进入默认首房（圣诞双层小屋 xmas_duplex）
// 统一串联：RoomManager / HpaPathfinder / DecorSystem / ToyBallSystem / CatAiCoordinator / PhotoWallSystem / MusicManager / FarewellFlow
public class GameManager : MonoBehaviour
{
    public static GameManager Instance { get; private set; }

    public OrbitCameraTouch orbitCamera;
    public CoverScreen coverScreen;
    public PurrMewHud hud;

    public bool GameEntered { get; private set; }
    public string RoomIntroTitle { get; private set; } = "";
    public string RoomIntroSub { get; private set; } = "";
    public float RoomIntroTimer { get; private set; }

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        EnsureSubsystems();
    }

    void EnsureSubsystems()
    {
        if (QualityManager.Instance == null) gameObject.AddComponent<QualityManager>();
        if (CatAudioManager.Instance == null) gameObject.AddComponent<CatAudioManager>();
        if (MusicManager.Instance == null) gameObject.AddComponent<MusicManager>();
        if (FarewellFlow.Instance == null) gameObject.AddComponent<FarewellFlow>();
        if (PhotoAlbumData.Instance == null) gameObject.AddComponent<PhotoAlbumData>();
        if (SnapshotAlbum.Instance == null) gameObject.AddComponent<SnapshotAlbum>();
        if (PhotoWallSystem.Instance == null) gameObject.AddComponent<PhotoWallSystem>();
        if (HpaPathfinder.Instance == null) gameObject.AddComponent<HpaPathfinder>();
        if (DecorSystem.Instance == null) gameObject.AddComponent<DecorSystem>();
        if (ToyBallSystem.Instance == null) gameObject.AddComponent<ToyBallSystem>();
        if (CatAiCoordinator.Instance == null) gameObject.AddComponent<CatAiCoordinator>();
        if (RoomManager.Instance == null)
        {
            var rm = gameObject.AddComponent<RoomManager>();
            rm.mainCamera = Camera.main;
            var lights = FindObjectsOfType<Light>();
            for (int i = 0; i < lights.Length; i++)
            {
                if (lights[i].type == LightType.Directional && rm.sunLight == null) rm.sunLight = lights[i];
                else if (lights[i].type == LightType.Point && rm.fillLight == null) rm.fillLight = lights[i];
            }
        }
        if (orbitCamera == null) orbitCamera = FindObjectOfType<OrbitCameraTouch>();
        if (coverScreen == null) coverScreen = FindObjectOfType<CoverScreen>();
        if (hud == null) hud = FindObjectOfType<PurrMewHud>();
    }

    void Start()
    {
        if (FarewellFlow.Instance != null)
        {
            FarewellFlow.Instance.OnFarewellCompleted += HandleFarewellCompleted;
            FarewellFlow.Instance.OnReturnToTitleRequested += HandleReturnToTitle;
        }
        if (RoomManager.Instance != null)
        {
            RoomManager.Instance.OnRoomChanged += HandleRoomChanged;
        }

        // 先加载默认圣诞双层小屋到后台，等封面点「进入 -> 耳机提示」后立刻无缝展示
        SwitchRoom("xmas_duplex", showIntro: false);
    }

    public void OnCoverEnteredGame()
    {
        GameEntered = true;
        if (MusicManager.Instance != null) MusicManager.Instance.FinishFarewellEnter();
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ResetAllCatAI();
        if (RoomManager.Instance != null && RoomManager.Instance.ActiveSpec != null)
            ShowRoomIntro(RoomManager.Instance.ActiveSpec);
    }

    public void ReturnToHomeCover()
    {
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode)
            PhotoWallSystem.Instance.ExitPhotoWallMode();
        if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = false;
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ExitAllInteractiveModes(false);
        DismissRoomIntro();
        var cs = coverScreen != null ? coverScreen : CoverScreen.Instance;
        if (cs != null)
        {
            coverScreen = cs;
            cs.ShowTitleManual();
        }
    }

    public void SwitchRoom(string roomId, bool showIntro = true)
    {
        if (RoomManager.Instance == null) return;
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode)
            PhotoWallSystem.Instance.ExitPhotoWallMode();
        if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = false;
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ResetAllCatAI();

        RoomManager.Instance.SwitchRoom(roomId);
        if (showIntro && GameEntered && RoomManager.Instance.ActiveSpec != null)
            ShowRoomIntro(RoomManager.Instance.ActiveSpec);
    }

    void HandleRoomChanged(RoomDefinitions.RoomSpec spec)
    {
        if (spec == null) return;
        if (HpaPathfinder.Instance != null) HpaPathfinder.Instance.BakeRoom(spec);
        if (DecorSystem.Instance != null) DecorSystem.Instance.SwitchRoom(spec);
        if (ToyBallSystem.Instance != null) ToyBallSystem.Instance.SetRoom(spec);
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.PlaceCatsForRoom(spec);
        if (PhotoWallSystem.Instance != null) PhotoWallSystem.Instance.RebuildForRoom(spec);
        if (CatAiCoordinator.Instance != null)
            CatAiCoordinator.Instance.SetStatusMessage($"已进入「{spec.shortLabel}」· 轻点猫猫看面板 / 摸头伸手撸猫 / 长按提猫放高处！");

        ApplyCameraForRoom(spec);
    }

    public void ApplyCameraForRoom(RoomDefinitions.RoomSpec spec)
    {
        if (spec == null || orbitCamera == null) return;
        bool portrait = Screen.height > Screen.width;
        Vector3 camPos = portrait ? spec.camPortrait : spec.camLandscape;
        orbitCamera.FocusRoomView(camPos, spec.camTarget);
    }

    void ShowRoomIntro(RoomDefinitions.RoomSpec spec)
    {
        if (spec == null || string.IsNullOrEmpty(spec.introTitle)) return;
        RoomIntroTitle = spec.introTitle;
        RoomIntroSub = spec.introSub ?? "";
        RoomIntroTimer = 4.6f;
    }

    public void DismissRoomIntro() => RoomIntroTimer = 0f;

    void HandleFarewellCompleted(FarewellFlow.FarewellState st)
    {
        if (st != null && st.deleteMochi && CatAiCoordinator.Instance != null)
        {
            var mashu = CatAiCoordinator.Instance.FindCatByKey("mashu");
            if (mashu != null) mashu.gameObject.SetActive(false);
        }
        if (PhotoWallSystem.Instance != null) PhotoWallSystem.Instance.RefreshCards();
    }

    void HandleReturnToTitle()
    {
        GameEntered = false;
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode)
            PhotoWallSystem.Instance.ExitPhotoWallMode();
        if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = false;
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ExitAllInteractiveModes(false);
        var cs = coverScreen != null ? coverScreen : CoverScreen.Instance;
        if (cs != null)
        {
            coverScreen = cs;
            cs.ShowAfterFarewell();
        }
    }

    void Update()
    {
        if (RoomIntroTimer > 0f) RoomIntroTimer = Mathf.Max(0f, RoomIntroTimer - Time.unscaledDeltaTime);
    }
}
