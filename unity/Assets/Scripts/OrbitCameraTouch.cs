using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;

// 1:1 移植 Web main.js 相机控制与全场景交互状态机：
// - 单指/左键阻尼旋转、双指/滚轮缩放（maxDistance=135 完美覆盖 Bruno/AT/Sakura 等大场景）
// - 0.65s 长按提猫 + 34px 屏幕容差拾取 + 绿色环形进度条 + 3D 落点光环 + Layer9 家具高台/二层落猫 + 1.3m 设施吸附 + 3次左右摇晃眩晕
// - 轻点猫猫：正常模式弹出性格面板+👀表情；摸头模式触发卡通小手撸猫+蹭手手
// - 两步倒猫粮 / 两步点击单坨猫屎铲屎 / 3D 沙滩球抓取抛投 / 3D 照片墙点击进入与翻卡看大图
public class OrbitCameraTouch : MonoBehaviour
{
    public Vector3 defaultPortraitPos = new Vector3(-12.8f, 9.6f, -13.0f);
    public Vector3 defaultLandscapePos = new Vector3(-11.2f, 8.4f, -11.4f);
    public Vector3 defaultTarget = new Vector3(-0.15f, 2.55f, 0.55f);

    public float minDistance = 1.4f;
    public float maxDistance = 135.0f;
    public float minPitch = 5f;
    public float maxPitch = 84f;
    public float rotateSpeed = 0.24f;
    public float damping = 9f;

    public const float HoldDuration = 0.65f;
    public const float HoldRingDelay = 0.12f;

    public RiggedCatController followCat;
    public Vector3 CurrentTarget => focusPoint;

    // 供 UGUI 绘制 0.12s -> 0.65s 绿色环形提猫进度条
    public bool IsShowingHoldRing { get; private set; }
    public float HoldRingProgress01 { get; private set; }
    public Vector2 HoldRingScreenPos { get; private set; }

    Vector3 focusPoint;
    float yaw;
    float pitch;
    float distance;

    float targetYaw;
    float targetPitch;
    float targetDistance;
    Vector3 targetFocus;

    bool gliding;
    Vector3 glideStartFocus, glideEndFocus;
    float glideStartYaw, glideEndYaw;
    float glideStartPitch, glideEndPitch;
    float glideStartDist, glideEndDist;
    float glideElapsed, glideDuration;

    Vector2 pressPos;
    Vector2 lastPointerPos;
    float pressTime;
    bool dragged;
    bool pointerStartedOnUI;
    bool pressing;
    RiggedCatController pressCandidateCat;
    RiggedCatController shakeTrackCat;
    bool draggingDecorItem;
    bool draggingBall;
    Vector3 lastBallWorldPos;
    Vector3 ballThrowVel;
    bool pressedPhotoWallEntry;
    float lastPinch;
    Vector2 lastTwoFingerMid;
    bool twoFingerGesture;
    bool suppressSingleUntilRelease;
    bool lastPortrait;

    static readonly List<RaycastResult> s_uiHits = new List<RaycastResult>(16);

    public static OrbitCameraTouch Instance { get; private set; }

    void Awake()
    {
        Instance = this;
    }

    void Start()
    {
        Input.simulateMouseWithTouches = false;
        lastPortrait = Screen.height >= Screen.width;
        ApplyDefaultOverview(instant: true);
    }

    public void StopFollowCat()
    {
        followCat = null;
    }

    public void CancelGlide()
    {
        gliding = false;
    }

    public void GlideToExact(Vector3 camPos, Vector3 target, float dur = 0.65f, bool instant = false)
    {
        followCat = null;
        ComputeSpherical(camPos, target, out float y, out float p, out float dist);
        if (instant || dur <= 0.01f)
        {
            focusPoint = targetFocus = target;
            yaw = targetYaw = y;
            pitch = targetPitch = p;
            distance = targetDistance = dist;
            gliding = false;
            ApplyTransform();
        }
        else
        {
            StartGlide(target, y, p, dist, dur);
        }
    }

    void ComputeSpherical(Vector3 camPos, Vector3 target, out float y, out float p, out float dist)
    {
        Vector3 offset = camPos - target;
        dist = Mathf.Clamp(offset.magnitude, minDistance, maxDistance);
        p = Mathf.Clamp(Mathf.Asin(Mathf.Clamp(offset.y / Mathf.Max(0.001f, dist), -1f, 1f)) * Mathf.Rad2Deg, -35f, maxPitch);
        y = Mathf.Atan2(-offset.x, -offset.z) * Mathf.Rad2Deg;
    }

    public void FocusRoomView(Vector3 camPos, Vector3 target, bool instant = false)
    {
        followCat = null;
        var spec = RoomManager.Instance != null ? RoomManager.Instance.ActiveSpec : null;
        if (spec != null)
        {
            defaultPortraitPos = spec.camPortrait;
            defaultLandscapePos = spec.camLandscape;
            defaultTarget = spec.camTarget;
        }
        else
        {
            defaultPortraitPos = camPos;
            defaultLandscapePos = camPos;
            defaultTarget = target;
        }
        GlideToExact(camPos, target, 0.65f, instant);
    }

    public void ApplyDefaultOverview(bool instant = false)
    {
        followCat = null;
        var spec = RoomManager.Instance != null ? RoomManager.Instance.ActiveSpec : null;
        if (spec != null)
        {
            defaultPortraitPos = spec.camPortrait;
            defaultLandscapePos = spec.camLandscape;
            defaultTarget = spec.camTarget;
        }
        bool portrait = Screen.height >= Screen.width;
        Vector3 camPos = portrait ? defaultPortraitPos : defaultLandscapePos;
        FocusRoomView(camPos, defaultTarget, instant);
    }

    public void FocusCat(RiggedCatController cat, bool instant = false)
    {
        followCat = cat;
        if (cat == null)
        {
            ApplyDefaultOverview(instant);
            return;
        }
        Vector3 fp = cat.GetFocusPoint();
        float catFrontYaw = cat.transform.eulerAngles.y;
        float camLookYaw = catFrontYaw + 180f - 24f;
        float desiredDist = (Screen.height >= Screen.width ? 3.2f : 2.5f) * cat.ScaleRatio;
        float desiredPitch = 20f;

        if (instant)
        {
            focusPoint = targetFocus = fp;
            yaw = targetYaw = camLookYaw;
            pitch = targetPitch = desiredPitch;
            distance = targetDistance = desiredDist;
            gliding = false;
            ApplyTransform();
        }
        else
        {
            StartGlide(fp, camLookYaw, desiredPitch, desiredDist, 0.65f);
        }
    }

    void StartGlide(Vector3 endFocus, float endYaw, float endPitch, float endDist, float dur)
    {
        gliding = true;
        glideStartFocus = focusPoint;
        glideEndFocus = endFocus;
        glideStartYaw = yaw;
        glideEndYaw = yaw + Mathf.DeltaAngle(yaw, endYaw);
        glideStartPitch = pitch;
        glideEndPitch = endPitch;
        glideStartDist = distance;
        glideEndDist = endDist;
        glideElapsed = 0f;
        glideDuration = Mathf.Max(0.1f, dur);
    }

    bool IsBlockedByFullOverlay()
    {
        if (CoverScreen.Instance != null && CoverScreen.Instance.IsCoverVisible) return true;
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsRunning) return true;
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsLightboxOpen) return true;
        if (PurrMewHud.Instance != null && PurrMewHud.Instance.IsBlockingModalOpen) return true;
        return false;
    }

    public static bool IsPointerOverUI(Vector2 screenPos)
    {
        if (EventSystem.current != null)
        {
            var ped = new PointerEventData(EventSystem.current) { position = screenPos };
            s_uiHits.Clear();
            EventSystem.current.RaycastAll(ped, s_uiHits);
            for (int i = 0; i < s_uiHits.Count; i++)
            {
                if (s_uiHits[i].gameObject != null && s_uiHits[i].gameObject.activeInHierarchy)
                    return true;
            }
        }
        return PurrMewHud.IsPointerOverHud(screenPos);
    }

    void Update()
    {
        bool portrait = Screen.height >= Screen.width;
        if (portrait != lastPortrait)
        {
            lastPortrait = portrait;
            if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode && Camera.main != null)
            {
                if (PhotoWallSystem.Instance.GetWallCameraView(Camera.main.fieldOfView, Camera.main.aspect, out Vector3 cp, out Vector3 tp))
                    GlideToExact(cp, tp, 0.35f);
            }
            else if (followCat == null && !gliding) ApplyDefaultOverview(instant: false);
        }

        if (!IsBlockedByFullOverlay())
        {
            HandleInput();
            UpdateHoldProgress();
        }
        else if (pressing)
        {
            CancelPress();
        }
        else
        {
            IsShowingHoldRing = false;
            HoldRingProgress01 = 0f;
        }

        float dt = Mathf.Min(Time.unscaledDeltaTime, 0.05f);
        if (gliding)
        {
            glideElapsed += dt;
            float u = Mathf.Clamp01(glideElapsed / glideDuration);
            float ease = u * u * (3f - 2f * u);
            if (followCat != null) glideEndFocus = followCat.GetFocusPoint();

            focusPoint = Vector3.Lerp(glideStartFocus, glideEndFocus, ease);
            yaw = Mathf.Lerp(glideStartYaw, glideEndYaw, ease);
            pitch = Mathf.Lerp(glideStartPitch, glideEndPitch, ease);
            distance = Mathf.Lerp(glideStartDist, glideEndDist, ease);

            targetFocus = focusPoint;
            targetYaw = yaw;
            targetPitch = pitch;
            targetDistance = distance;

            if (u >= 1f) gliding = false;
        }
        else
        {
            if (followCat != null && (CatAiCoordinator.Instance == null || CatAiCoordinator.Instance.HeldCat != followCat))
                targetFocus = followCat.GetFocusPoint();

            float k = 1f - Mathf.Exp(-damping * dt);
            focusPoint = Vector3.Lerp(focusPoint, targetFocus, k);
            yaw = Mathf.Lerp(yaw, targetYaw, k);
            pitch = Mathf.Lerp(pitch, targetPitch, k);
            distance = Mathf.Lerp(distance, targetDistance, k);
        }

        ApplyTransform();
    }

    void UpdateHoldProgress()
    {
        if (!pressing || pointerStartedOnUI || dragged || pressCandidateCat == null)
        {
            IsShowingHoldRing = false;
            HoldRingProgress01 = 0f;
            return;
        }
        if (CatAiCoordinator.Instance == null || CatAiCoordinator.Instance.HeldCat != null)
        {
            IsShowingHoldRing = false;
            HoldRingProgress01 = 0f;
            return;
        }
        if ((DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode) ||
            (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode))
        {
            IsShowingHoldRing = false;
            HoldRingProgress01 = 0f;
            return;
        }

        float elapsed = Time.unscaledTime - pressTime;
        if (elapsed < HoldRingDelay)
        {
            IsShowingHoldRing = false;
            HoldRingProgress01 = 0f;
            return;
        }

        IsShowingHoldRing = true;
        HoldRingScreenPos = lastPointerPos;
        HoldRingProgress01 = Mathf.Clamp01((elapsed - HoldRingDelay) / (HoldDuration - HoldRingDelay));

        if (elapsed >= HoldDuration)
        {
            IsShowingHoldRing = false;
            HoldRingProgress01 = 0f;
            var cat = pressCandidateCat;
            pressCandidateCat = null;
            shakeTrackCat = cat;
            CatAiCoordinator.Instance.BeginHoldCat(cat);
            if (PurrMewHud.Instance != null) PurrMewHud.Instance.SelectCatOnly(cat);
        }
    }

    void CancelPress()
    {
        pressing = false;
        IsShowingHoldRing = false;
        HoldRingProgress01 = 0f;
        pressCandidateCat = null;
        shakeTrackCat = null;
        draggingDecorItem = false;
        pressedPhotoWallEntry = false;
        if (draggingBall && ToyBallSystem.Instance != null)
        {
            draggingBall = false;
            ToyBallSystem.Instance.ReleaseThrow(Vector3.zero);
        }
        if (CatAiCoordinator.Instance != null && CatAiCoordinator.Instance.HeldCat != null)
            CatAiCoordinator.Instance.ReleaseHeldCat();
    }

    void HandleInput()
    {
        if (Input.touchCount == 0)
        {
            twoFingerGesture = false;
            suppressSingleUntilRelease = false;
        }

        if (Input.touchCount >= 2)
        {
            Touch a = Input.GetTouch(0);
            Touch b = Input.GetTouch(1);
            Vector2 mid = (a.position + b.position) * 0.5f;
            float d = Vector2.Distance(a.position, b.position);
            bool gestureStart = !twoFingerGesture || a.phase == TouchPhase.Began || b.phase == TouchPhase.Began;
            if (gestureStart)
            {
                CancelPress();
                lastPinch = d;
                lastTwoFingerMid = mid;
            }
            twoFingerGesture = true;
            suppressSingleUntilRelease = true;
            IsShowingHoldRing = false;
            if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode)
            {
                dragged = true;
                return;
            }
            if (!gestureStart)
            {
                gliding = false;
                // 双指捏合缩放
                float step = (d - lastPinch) * Mathf.Max(0.02f, targetDistance * 0.0028f);
                targetDistance = Mathf.Clamp(targetDistance - step, minDistance, maxDistance);
                // 双指同时拖动平移镜头（沿地面跟随手指）
                PanByScreenDelta(mid - lastTwoFingerMid);
            }
            lastPinch = d;
            lastTwoFingerMid = mid;
            dragged = true;
            return;
        }

        if (Input.touchCount == 1)
        {
            Touch t = Input.GetTouch(0);
            if (suppressSingleUntilRelease)
            {
                // 双指手势中抬起一根手指：避免剩余手指误触发旋转/点击；只有全新落指才恢复正常单指操作
                if (t.phase != TouchPhase.Began)
                {
                    lastPointerPos = t.position;
                    return;
                }
                twoFingerGesture = false;
                suppressSingleUntilRelease = false;
            }
            if (t.phase == TouchPhase.Began) BeginPress(t.position);
            else if ((t.phase == TouchPhase.Moved || t.phase == TouchPhase.Stationary) && !pointerStartedOnUI)
            {
                Vector2 delta = t.position - lastPointerPos;
                lastPointerPos = t.position;
                if (delta.sqrMagnitude > 0f || (CatAiCoordinator.Instance != null && CatAiCoordinator.Instance.HeldCat != null) || draggingDecorItem || draggingBall)
                    Drag(delta, t.position);
            }
            else if ((t.phase == TouchPhase.Ended || t.phase == TouchPhase.Canceled) && !pointerStartedOnUI)
                EndPress(t.position);
            return;
        }

        // 桌面端调试：鼠标右键/中键拖动同样平移镜头（与 Web OrbitControls 右键平移一致）
        if ((Input.GetMouseButtonDown(1) || Input.GetMouseButtonDown(2)) && !IsPointerOverUI(Input.mousePosition))
        {
            CancelPress();
            lastPointerPos = Input.mousePosition;
        }
        if ((Input.GetMouseButton(1) || Input.GetMouseButton(2)) && !IsPointerOverUI(Input.mousePosition))
        {
            Vector2 panCur = Input.mousePosition;
            gliding = false;
            PanByScreenDelta(panCur - lastPointerPos);
            lastPointerPos = panCur;
            return;
        }

        if (Input.GetMouseButtonDown(0)) BeginPress(Input.mousePosition);
        if (Input.GetMouseButton(0) && !pointerStartedOnUI)
        {
            Vector2 cur = Input.mousePosition;
            Vector2 delta = cur - lastPointerPos;
            lastPointerPos = cur;
            if (delta.sqrMagnitude > 0f || (CatAiCoordinator.Instance != null && CatAiCoordinator.Instance.HeldCat != null) || draggingDecorItem || draggingBall)
                Drag(delta, cur);
        }
        if (Input.GetMouseButtonUp(0) && !pointerStartedOnUI) EndPress(Input.mousePosition);

        float wheel = Input.mouseScrollDelta.y;
        if (Mathf.Abs(wheel) > 0.01f && !IsPointerOverUI(Input.mousePosition) &&
            (PhotoWallSystem.Instance == null || !PhotoWallSystem.Instance.IsPhotoWallMode))
        {
            gliding = false;
            float zoomStep = Mathf.Max(0.45f, targetDistance * 0.12f);
            targetDistance = Mathf.Clamp(targetDistance - wheel * zoomStep, minDistance, maxDistance);
        }
    }

    // 双指（或鼠标右/中键）拖动平移：镜头目标沿地面跟随手指，并限制在当前房间边界内
    void PanByScreenDelta(Vector2 screenDelta)
    {
        if (screenDelta.sqrMagnitude < 0.0001f) return;
        var cam = GetComponent<Camera>();
        if (cam == null) return;

        followCat = null;
        float worldPerPixel = 2f * targetDistance * Mathf.Tan(cam.fieldOfView * 0.5f * Mathf.Deg2Rad) / Mathf.Max(1f, Screen.height);
        Vector3 right = transform.right;
        right.y = 0f;
        Vector3 forward = transform.forward;
        forward.y = 0f;
        if (right.sqrMagnitude < 0.0001f || forward.sqrMagnitude < 0.0001f) return;
        right.Normalize();
        forward.Normalize();
        float foreshorten = Mathf.Max(0.45f, Mathf.Abs(transform.forward.y));
        Vector3 move = (-right * screenDelta.x - forward * (screenDelta.y / foreshorten)) * worldPerPixel;
        targetFocus += move;
        targetFocus.y = focusPoint.y;

        var spec = RoomManager.Instance != null ? RoomManager.Instance.ActiveSpec : null;
        if (spec != null)
        {
            targetFocus.x = Mathf.Clamp(targetFocus.x, spec.bounds.minX, spec.bounds.maxX);
            targetFocus.z = Mathf.Clamp(targetFocus.z, spec.bounds.minZ, spec.bounds.maxZ);
        }
    }

    RiggedCatController PickCatAtScreenPos(Vector2 screenPos, Ray ray)
    {
        // 1. 优先精准物理碰撞体射线
        if (Physics.Raycast(ray, out RaycastHit hit, 140f))
        {
            var cat = hit.collider.GetComponentInParent<RiggedCatController>();
            if (cat != null && cat.gameObject.activeInHierarchy) return cat;
        }
        // 2. Web 1:1 34px 屏幕容差兜底（移动猫猫或小奶猫麻薯极易点中）
        var cam = GetComponent<Camera>();
        if (cam == null) return null;
        float tolPx = 34f * Mathf.Clamp(Screen.dpi > 0 ? Screen.dpi / 160f : 1f, 1f, 2.2f);
        float bestD = tolPx;
        RiggedCatController best = null;
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy) continue;
            Vector3 spBody = cam.WorldToScreenPoint(c.GetFocusPoint());
            if (spBody.z > 0.1f)
            {
                float d = Vector2.Distance(screenPos, new Vector2(spBody.x, spBody.y));
                if (d < bestD) { bestD = d; best = c; }
            }
            Vector3 spHead = cam.WorldToScreenPoint(c.GetHeadPoint());
            if (spHead.z > 0.1f)
            {
                float d = Vector2.Distance(screenPos, new Vector2(spHead.x, spHead.y));
                if (d < bestD) { bestD = d; best = c; }
            }
        }
        return best;
    }

    void BeginPress(Vector2 p)
    {
        pressPos = p;
        lastPointerPos = p;
        pressTime = Time.unscaledTime;
        dragged = false;
        pressing = true;
        pointerStartedOnUI = IsPointerOverUI(p);
        pressCandidateCat = null;
        shakeTrackCat = null;
        draggingDecorItem = false;
        draggingBall = false;
        pressedPhotoWallEntry = false;

        var cam = GetComponent<Camera>();
        if (cam == null || pointerStartedOnUI) return;

        // 房间开场卡片点击即关
        if (GameManager.Instance != null && GameManager.Instance.RoomIntroTimer > 0f)
        {
            GameManager.Instance.DismissRoomIntro();
            pointerStartedOnUI = true;
            return;
        }

        // 照片墙模式：仅记录轻点（在 EndPress 判定点击卡片/留言条/空白）
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode) return;

        Ray ray = cam.ScreenPointToRay(p);

        // 装修模式：点击或拖动家具
        if (DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode)
        {
            if (Physics.Raycast(ray, out RaycastHit dHit, 140f))
            {
                var found = DecorSystem.Instance.FindItemByTransform(dHit.collider.transform);
                if (found != null)
                {
                    DecorSystem.Instance.SelectItem(found);
                    draggingDecorItem = true;
                    return;
                }
            }
            return;
        }

        // 倒猫粮 / 铲屎模式：在 EndPress 处理点击设施，仍允许拖拽微调相机
        var ai = CatAiCoordinator.Instance;
        if (ai != null && (ai.IsPourMode || ai.IsScoopMode)) return;

        // 优先检测是否按到猫猫（物理 + 34px 容差）
        var pickedCat = PickCatAtScreenPos(p, ray);
        if (pickedCat != null)
        {
            pressCandidateCat = pickedCat;
            if (pickedCat.mode == RiggedCatController.CatMode.Pet) shakeTrackCat = pickedCat;
            return;
        }

        // 检测是否按到玩具沙滩球 / 3D 挂墙相册
        if (Physics.Raycast(ray, out RaycastHit hit, 140f))
        {
            if (ToyBallSystem.Instance != null && ToyBallSystem.Instance.BallTransform != null &&
                hit.collider.transform == ToyBallSystem.Instance.BallTransform)
            {
                draggingBall = true;
                ToyBallSystem.Instance.BeginGrab();
                lastBallWorldPos = ToyBallSystem.Instance.BallTransform.position;
                ballThrowVel = Vector3.zero;
                return;
            }
            if (hit.collider.GetComponent<PhotoWallSystem.HitTag>() != null)
            {
                pressedPhotoWallEntry = true;
                return;
            }
        }
    }

    bool RaycastFloorPlane(Vector2 screenPos, out Vector3 worldPt)
    {
        worldPt = Vector3.zero;
        var cam = GetComponent<Camera>();
        if (cam == null) return false;
        Ray ray = cam.ScreenPointToRay(screenPos);
        if (Physics.Raycast(ray, out RaycastHit hit, 140f, 1 << 8))
        {
            worldPt = hit.point;
            return true;
        }
        Plane floor = new Plane(Vector3.up, Vector3.zero);
        if (floor.Raycast(ray, out float enter))
        {
            worldPt = ray.GetPoint(enter);
            return true;
        }
        return false;
    }

    void Drag(Vector2 delta, Vector2 cur)
    {
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode) return;

        var cam = GetComponent<Camera>();
        var ai = CatAiCoordinator.Instance;

        // 1. 正在拎着猫拖拽（锁住镜头，支持高台 Layer 9 落点 + 3次左右摇晃眩晕）
        if (ai != null && ai.HeldCat != null)
        {
            if (CatOutfitSystem.Instance != null) CatOutfitSystem.Instance.TrackShake(ai.HeldCat, cur.x);
            if (cam != null) ai.DragHeldCatWithRay(cam.ScreenPointToRay(cur));
            dragged = true;
            return;
        }

        // 2. 正在抓着沙滩球拖拽准备抛投
        if (draggingBall && ToyBallSystem.Instance != null)
        {
            if (RaycastFloorPlane(cur, out Vector3 pt))
            {
                ToyBallSystem.Instance.DragBallTo(pt.x, pt.z);
                Vector3 curBallPos = ToyBallSystem.Instance.BallTransform.position;
                float dt = Mathf.Max(0.008f, Time.unscaledDeltaTime);
                Vector3 instVel = (curBallPos - lastBallWorldPos) / dt;
                ballThrowVel = Vector3.Lerp(ballThrowVel, new Vector3(instVel.x * 0.45f, 1.2f, instVel.z * 0.45f), 0.45f);
                lastBallWorldPos = curBallPos;
            }
            if (Vector2.Distance(cur, pressPos) > 10f) dragged = true;
            return;
        }

        // 3. 装修模式下拖动选中家具
        if (draggingDecorItem && DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode && DecorSystem.Instance.SelectedItem != null)
        {
            if (RaycastFloorPlane(cur, out Vector3 pt))
                DecorSystem.Instance.MoveSelected(pt.x, pt.z);
            dragged = true;
            return;
        }

        // 4. 按住猫等待 0.65s 提猫：移动 <= 12px 期间不转镜头，超过则取消提猫并正常转镜头
        float moveTol = 12f * Mathf.Clamp(Screen.dpi > 0 ? Screen.dpi / 160f : 1f, 1f, 2f);
        if (pressCandidateCat != null)
        {
            if (Vector2.Distance(cur, pressPos) <= moveTol) return;
            pressCandidateCat = null;
            IsShowingHoldRing = false;
        }

        // 5. 摸头摇晃眩晕彩蛋
        if (shakeTrackCat != null && CatOutfitSystem.Instance != null)
        {
            CatOutfitSystem.Instance.TrackShake(shakeTrackCat, cur.x);
        }
        else
        {
            gliding = false;
            targetYaw += delta.x * rotateSpeed;
            targetPitch = Mathf.Clamp(targetPitch - delta.y * rotateSpeed, minPitch, maxPitch);
        }

        if (Vector2.Distance(cur, pressPos) > moveTol)
            dragged = true;
    }

    void EndPress(Vector2 p)
    {
        pressing = false;
        IsShowingHoldRing = false;
        HoldRingProgress01 = 0f;
        var tappedCat = pressCandidateCat;
        bool wasBall = draggingBall;
        bool wasPwEntry = pressedPhotoWallEntry;
        pressCandidateCat = null;
        shakeTrackCat = null;
        draggingDecorItem = false;
        draggingBall = false;
        pressedPhotoWallEntry = false;

        var ai = CatAiCoordinator.Instance;
        var cam = GetComponent<Camera>();

        // 1. 放下拎着的猫
        if (ai != null && ai.HeldCat != null)
        {
            ai.ReleaseHeldCat();
            return;
        }

        // 2. 抛出抓着的沙滩球（或轻点踢球）
        if (wasBall && ToyBallSystem.Instance != null)
        {
            if (dragged && ballThrowVel.sqrMagnitude > 0.25f)
            {
                ToyBallSystem.Instance.ReleaseThrow(ballThrowVel);
            }
            else if (cam != null && ToyBallSystem.Instance.BallTransform != null)
            {
                Vector3 dir = ToyBallSystem.Instance.BallTransform.position - cam.transform.position;
                dir.y = 0f;
                if (dir.sqrMagnitude < 0.001f) dir = Vector3.forward;
                ToyBallSystem.Instance.ReleaseThrow(dir.normalized * 4.2f + Vector3.up * 1.4f);
            }
            else ToyBallSystem.Instance.ReleaseThrow(Vector3.zero);
            return;
        }

        float elapsedTap = Time.unscaledTime - pressTime;
        float moveTol = 16f * Mathf.Clamp(Screen.dpi > 0 ? Screen.dpi / 160f : 1f, 1f, 2f);
        bool isTap = !dragged && Vector2.Distance(p, pressPos) <= moveTol && elapsedTap < HoldDuration;
        if (!isTap || cam == null) return;

        Ray ray = cam.ScreenPointToRay(p);

        // 3. 照片墙模式内点击（卡片 / 留言条 / 空白返回全墙）
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode)
        {
            if (Physics.Raycast(ray, out RaycastHit pwHit, 140f))
            {
                var tag = pwHit.collider.GetComponent<PhotoWallSystem.HitTag>();
                if (tag != null)
                {
                    if (tag.isNoteStrip)
                    {
                        if (PurrMewHud.Instance != null) PurrMewHud.Instance.OnPhotoWallNoteStripClicked();
                        return;
                    }
                    if (tag.isCard && tag.slotIndex >= 0)
                    {
                        PhotoWallSystem.Instance.HandleCardClicked(tag.slotIndex);
                        return;
                    }
                }
            }
            if (PhotoWallSystem.Instance.FocusedCard >= 0) PhotoWallSystem.Instance.FocusCard(-1);
            return;
        }

        // 4. 装修模式轻点家具选中 / 轻点地板移动
        if (DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode)
        {
            if (Physics.Raycast(ray, out RaycastHit dHit, 140f))
            {
                var found = DecorSystem.Instance.FindItemByTransform(dHit.collider.transform);
                if (found != null) { DecorSystem.Instance.SelectItem(found); return; }
            }
            if (DecorSystem.Instance.SelectedItem != null && RaycastFloorPlane(p, out Vector3 pt))
                DecorSystem.Instance.MoveSelected(pt.x, pt.z);
            return;
        }

        // 5. 倒猫粮模式：点猫粮盆倒满粮
        if (ai != null && ai.IsPourMode)
        {
            if (Physics.Raycast(ray, out RaycastHit pHit, 140f))
            {
                var dTag = pHit.collider.GetComponentInParent<DecorSystem.DecorHitTag>();
                if (dTag != null && dTag.item != null && dTag.item.type == "food_bowl")
                {
                    ai.PourIntoBowl(dTag.item);
                    return;
                }
            }
            // 容差检查：点中盆附近 48px 也算命中
            var bowls = DecorSystem.Instance != null ? DecorSystem.Instance.FindItemsByType("food_bowl") : null;
            if (bowls != null)
            {
                for (int i = 0; i < bowls.Count; i++)
                {
                    Vector3 sp = cam.WorldToScreenPoint(bowls[i].root.transform.position + Vector3.up * 0.12f);
                    if (sp.z > 0.1f && Vector2.Distance(p, new Vector2(sp.x, sp.y)) < 68f)
                    { ai.PourIntoBowl(bowls[i]); return; }
                }
            }
            return;
        }

        // 6. 铲屎模式：点单坨猫屎结块清理
        if (ai != null && ai.IsScoopMode)
        {
            if (Physics.Raycast(ray, out RaycastHit sHit, 140f))
            {
                var dTag = sHit.collider.GetComponent<DecorSystem.DecorHitTag>() ?? sHit.collider.GetComponentInParent<DecorSystem.DecorHitTag>();
                if (dTag != null && dTag.item != null && dTag.item.type == "litter_box")
                {
                    ai.ScoopSingleClump(dTag.item, dTag.clumpIndex);
                    return;
                }
            }
            var dirty = ai.ScoopTargetBox ?? (DecorSystem.Instance != null ? DecorSystem.Instance.FindDirtyLitterBox() : null);
            if (dirty != null && dirty.root != null)
            {
                Vector3 sp = cam.WorldToScreenPoint(dirty.root.transform.position + Vector3.up * 0.22f);
                if (sp.z > 0.1f && Vector2.Distance(p, new Vector2(sp.x, sp.y)) < 85f)
                { ai.ScoopSingleClump(dirty, -1); return; }
            }
            return;
        }

        // 7. 轻点猫猫：摸头模式 -> 伸手撸猫；正常模式 -> 性格面板 + 👀
        if (tappedCat != null)
        {
            if (ai != null && ai.IsPetMode)
            {
                ai.StartSingleCatHandPet(tappedCat);
            }
            else if (PurrMewHud.Instance != null)
            {
                PurrMewHud.Instance.OnCatTappedNormal(tappedCat);
            }
            return;
        }

        // 8. 轻点 3D 照片墙 -> 进入沉浸相册视角
        if (wasPwEntry && PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.HasActiveWall)
        {
            PhotoWallSystem.Instance.EnterPhotoWallMode(true);
            return;
        }
    }

    void ApplyTransform()
    {
        Quaternion rot = Quaternion.Euler(pitch, yaw, 0f);
        transform.position = focusPoint - rot * Vector3.forward * distance;
        transform.rotation = rot;
    }
}
