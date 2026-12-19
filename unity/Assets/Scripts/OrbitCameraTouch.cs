using UnityEngine;

// Smooth damped OrbitCamera ported from main.js OrbitControls + touch gestures.
// Supports single-finger/left-mouse orbit, pinch/wheel zoom, smooth glide to rooms/cats/overview,
// tap-to-pet, long-press hold/drag cat to floor or high perches, tap ball to kick, and decor item drag.
public class OrbitCameraTouch : MonoBehaviour
{
    public Vector3 defaultPortraitPos = new Vector3(13.5f, 11.2f, 13.5f);
    public Vector3 defaultLandscapePos = new Vector3(10.5f, 9.0f, 10.5f);
    public Vector3 defaultTarget = new Vector3(0.0f, 1.4f, 0.0f);

    public float minDistance = 1.6f;
    public float maxDistance = 42.0f;
    public float minPitch = 7f;
    public float maxPitch = 82f;
    public float rotateSpeed = 0.24f;
    public float damping = 9f;

    public RiggedCatController followCat;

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
    float pressTime;
    bool dragged;
    bool pointerStartedOnUI;
    bool pressing;
    RiggedCatController pressCandidateCat;
    RiggedCatController shakeTrackCat;
    bool draggingDecorItem;
    float lastPinch;
    bool lastPortrait;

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

        Vector3 offset = camPos - target;
        float dist = Mathf.Clamp(offset.magnitude, minDistance, maxDistance);
        float p = Mathf.Clamp(Mathf.Asin(Mathf.Clamp(offset.y / Mathf.Max(0.001f, dist), -1f, 1f)) * Mathf.Rad2Deg, minPitch, maxPitch);
        float y = Mathf.Atan2(-offset.x, -offset.z) * Mathf.Rad2Deg;

        if (instant)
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
            StartGlide(target, y, p, dist, 0.65f);
        }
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

    bool IsBlockedByOverlay()
    {
        if (CoverScreen.Instance != null && CoverScreen.Instance.IsCoverVisible) return true;
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsRunning) return true;
        if (PhotoWallSystem.Instance != null && (PhotoWallSystem.Instance.IsLightboxOpen || PhotoWallSystem.Instance.IsPhotoWallMode)) return true;
        if (PurrMewHud.Instance != null && PurrMewHud.Instance.IsModalOpen) return true;
        return false;
    }

    void Update()
    {
        bool portrait = Screen.height >= Screen.width;
        if (portrait != lastPortrait)
        {
            lastPortrait = portrait;
            if (followCat == null && !gliding) ApplyDefaultOverview(instant: false);
        }

        if (!IsBlockedByOverlay())
        {
            HandleInput();
            CheckLongPressHold();
        }
        else if (pressing)
        {
            CancelPress();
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
            {
                targetFocus = followCat.GetFocusPoint();
            }
            float k = 1f - Mathf.Exp(-damping * dt);
            focusPoint = Vector3.Lerp(focusPoint, targetFocus, k);
            yaw = Mathf.Lerp(yaw, targetYaw, k);
            pitch = Mathf.Lerp(pitch, targetPitch, k);
            distance = Mathf.Lerp(distance, targetDistance, k);
        }

        ApplyTransform();
    }

    void CheckLongPressHold()
    {
        if (!pressing || pointerStartedOnUI || dragged || pressCandidateCat == null) return;
        if (CatAiCoordinator.Instance == null || CatAiCoordinator.Instance.HeldCat != null) return;
        if (DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode) return;

        if (Time.unscaledTime - pressTime >= 0.45f)
        {
            CatAiCoordinator.Instance.BeginHoldCat(pressCandidateCat);
            pressCandidateCat = null;
        }
    }

    void CancelPress()
    {
        pressing = false;
        pressCandidateCat = null;
        shakeTrackCat = null;
        draggingDecorItem = false;
        if (CatAiCoordinator.Instance != null && CatAiCoordinator.Instance.HeldCat != null)
            CatAiCoordinator.Instance.ReleaseHeldCat();
    }

    void HandleInput()
    {
        if (Input.touchCount >= 2)
        {
            if (CatAiCoordinator.Instance != null && CatAiCoordinator.Instance.HeldCat != null)
                CatAiCoordinator.Instance.ReleaseHeldCat();
            pressCandidateCat = null;
            Touch a = Input.GetTouch(0);
            Touch b = Input.GetTouch(1);
            float d = Vector2.Distance(a.position, b.position);
            if (a.phase == TouchPhase.Began || b.phase == TouchPhase.Began) lastPinch = d;
            else
            {
                gliding = false;
                targetDistance = Mathf.Clamp(targetDistance - (d - lastPinch) * 0.025f, minDistance, maxDistance);
            }
            lastPinch = d;
            dragged = true;
            return;
        }

        if (Input.touchCount == 1)
        {
            Touch t = Input.GetTouch(0);
            if (t.phase == TouchPhase.Began) BeginPress(t.position);
            else if (t.phase == TouchPhase.Moved && !pointerStartedOnUI) Drag(t.deltaPosition, t.position);
            else if ((t.phase == TouchPhase.Ended || t.phase == TouchPhase.Canceled) && !pointerStartedOnUI) EndPress(t.position);
            return;
        }

        if (Input.GetMouseButtonDown(0)) BeginPress(Input.mousePosition);
        if (Input.GetMouseButton(0) && !pointerStartedOnUI)
        {
            Vector2 delta = new Vector2(Input.GetAxisRaw("Mouse X"), Input.GetAxisRaw("Mouse Y")) * 12f;
            if (delta.sqrMagnitude > 0f || (CatAiCoordinator.Instance != null && CatAiCoordinator.Instance.HeldCat != null) || draggingDecorItem)
                Drag(delta, Input.mousePosition);
        }
        if (Input.GetMouseButtonUp(0) && !pointerStartedOnUI) EndPress(Input.mousePosition);

        float wheel = Input.mouseScrollDelta.y;
        if (Mathf.Abs(wheel) > 0.01f && !PurrMewHud.IsPointerOverHud(Input.mousePosition))
        {
            gliding = false;
            float zoomStep = Mathf.Max(0.45f, targetDistance * 0.12f);
            targetDistance = Mathf.Clamp(targetDistance - wheel * zoomStep, minDistance, maxDistance);
        }
    }

    void BeginPress(Vector2 p)
    {
        pressPos = p;
        pressTime = Time.unscaledTime;
        dragged = false;
        pressing = true;
        pointerStartedOnUI = PurrMewHud.IsPointerOverHud(p);
        pressCandidateCat = null;
        shakeTrackCat = null;
        draggingDecorItem = false;

        var cam = GetComponent<Camera>();
        if (cam == null || pointerStartedOnUI) return;

        Ray ray = cam.ScreenPointToRay(p);
        if (DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode)
        {
            if (Physics.Raycast(ray, out RaycastHit dHit, 120f))
            {
                var found = FindDecorItemByTransform(dHit.collider.transform);
                if (found != null)
                {
                    DecorSystem.Instance.SelectItem(found);
                    draggingDecorItem = true;
                    return;
                }
            }
            return;
        }

        if (Physics.Raycast(ray, out RaycastHit hit, 120f))
        {
            var cat = hit.collider.GetComponentInParent<RiggedCatController>();
            if (cat != null)
            {
                pressCandidateCat = cat;
                if (cat.mode == RiggedCatController.CatMode.Pet)
                    shakeTrackCat = cat;
            }
        }
    }

    DecorSystem.DecorItem FindDecorItemByTransform(Transform tr)
    {
        if (DecorSystem.Instance == null || tr == null) return null;
        var items = DecorSystem.Instance.Items;
        for (int i = 0; i < items.Count; i++)
        {
            if (items[i].root != null && tr.IsChildOf(items[i].root.transform))
                return items[i];
        }
        return null;
    }

    bool RaycastFloorPlane(Vector2 screenPos, out Vector3 worldPt)
    {
        worldPt = Vector3.zero;
        var cam = GetComponent<Camera>();
        if (cam == null) return false;
        Ray ray = cam.ScreenPointToRay(screenPos);
        if (Physics.Raycast(ray, out RaycastHit hit, 120f, 1 << 8))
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
        gliding = false;

        // 1. 正在拎着猫拖拽
        if (CatAiCoordinator.Instance != null && CatAiCoordinator.Instance.HeldCat != null)
        {
            if (RaycastFloorPlane(cur, out Vector3 pt))
                CatAiCoordinator.Instance.DragHeldCatTo(pt.x, pt.z);
            dragged = true;
            return;
        }

        // 2. 装修模式下拖动选中家具
        if (draggingDecorItem && DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode && DecorSystem.Instance.SelectedItem != null)
        {
            if (RaycastFloorPlane(cur, out Vector3 pt))
                DecorSystem.Instance.MoveSelected(pt.x, pt.z);
            dragged = true;
            return;
        }

        // 3. 摸头摇晃眩晕彩蛋
        if (shakeTrackCat != null && CatOutfitSystem.Instance != null)
        {
            CatOutfitSystem.Instance.TrackShake(shakeTrackCat, cur.x);
        }
        else
        {
            targetYaw += delta.x * rotateSpeed;
            targetPitch = Mathf.Clamp(targetPitch - delta.y * rotateSpeed, minPitch, maxPitch);
        }
        if (Vector2.Distance(cur, pressPos) > 12f * Mathf.Max(1f, Screen.dpi / 160f))
        {
            dragged = true;
            pressCandidateCat = null;
        }
    }

    void EndPress(Vector2 p)
    {
        pressing = false;
        pressCandidateCat = null;
        draggingDecorItem = false;

        if (CatAiCoordinator.Instance != null && CatAiCoordinator.Instance.HeldCat != null)
        {
            CatAiCoordinator.Instance.ReleaseHeldCat();
            return;
        }

        if (dragged || Time.unscaledTime - pressTime > 0.42f) return;
        var cam = GetComponent<Camera>();
        if (cam == null) return;
        Ray ray = cam.ScreenPointToRay(p);

        // 装修模式轻点地板移动选中家具
        if (DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode)
        {
            if (Physics.Raycast(ray, out RaycastHit dHit, 120f))
            {
                var found = FindDecorItemByTransform(dHit.collider.transform);
                if (found != null)
                {
                    DecorSystem.Instance.SelectItem(found);
                    return;
                }
            }
            if (DecorSystem.Instance.SelectedItem != null && RaycastFloorPlane(p, out Vector3 pt))
                DecorSystem.Instance.MoveSelected(pt.x, pt.z);
            return;
        }

        if (Physics.Raycast(ray, out RaycastHit hit, 120f))
        {
            var cat = hit.collider.GetComponentInParent<RiggedCatController>();
            if (cat != null)
            {
                PurrMewHud.SelectAndPetCat(cat);
                return;
            }
            if (ToyBallSystem.Instance != null && ToyBallSystem.Instance.BallTransform != null &&
                hit.collider.transform == ToyBallSystem.Instance.BallTransform)
            {
                Vector3 dir = (ToyBallSystem.Instance.BallTransform.position - cam.transform.position);
                dir.y = 0f;
                if (dir.sqrMagnitude < 0.001f) dir = Vector3.forward;
                ToyBallSystem.Instance.GiveImpulse(dir.normalized * 4.2f + Vector3.up * 1.4f);
                return;
            }
        }
    }

    void ApplyTransform()
    {
        Quaternion rot = Quaternion.Euler(pitch, yaw, 0f);
        transform.position = focusPoint - rot * Vector3.forward * distance;
        transform.rotation = rot;
    }
}
