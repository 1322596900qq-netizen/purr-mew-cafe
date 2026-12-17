using UnityEngine;

// Smooth damped OrbitCamera ported from main.js OrbitControls + touch gestures.
// Supports single-finger/left-mouse orbit, pinch/wheel zoom, smooth glide to cats/overview, and tap-to-pet.
public class OrbitCameraTouch : MonoBehaviour
{
    public Vector3 defaultPortraitPos = new Vector3(22.0f, 19.2f, 22.0f);
    public Vector3 defaultLandscapePos = new Vector3(14.5f, 12.8f, 14.5f);
    public Vector3 defaultTarget = new Vector3(0.2f, 1.3f, 0.1f);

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
    RiggedCatController shakeTrackCat;
    float shakeLastScreenX;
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

    public void ApplyDefaultOverview(bool instant = false)
    {
        followCat = null;
        bool portrait = Screen.height >= Screen.width;
        Vector3 camPos = portrait ? defaultPortraitPos : defaultLandscapePos;
        Vector3 offset = camPos - defaultTarget;
        float dist = offset.magnitude;
        float p = Mathf.Asin(Mathf.Clamp(offset.y / Mathf.Max(0.001f, dist), -1f, 1f)) * Mathf.Rad2Deg;
        float y = Mathf.Atan2(-offset.x, -offset.z) * Mathf.Rad2Deg;

        if (instant)
        {
            focusPoint = targetFocus = defaultTarget;
            yaw = targetYaw = y;
            pitch = targetPitch = p;
            distance = targetDistance = dist;
            gliding = false;
            ApplyTransform();
        }
        else
        {
            StartGlide(defaultTarget, y, p, dist, 0.65f);
        }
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
        // Frame cat cleanly from front-3/4 angle so its HD face and velvet fur shine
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

    void Update()
    {
        bool portrait = Screen.height >= Screen.width;
        if (portrait != lastPortrait && followCat == null && !gliding)
        {
            lastPortrait = portrait;
            ApplyDefaultOverview(instant: false);
        }

        HandleInput();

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
            if (followCat != null)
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

    void HandleInput()
    {
        if (Input.touchCount >= 2)
        {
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
            else if (t.phase == TouchPhase.Moved && !pointerStartedOnUI) Drag(t.deltaPosition);
            else if (t.phase == TouchPhase.Ended && !pointerStartedOnUI) EndPress(t.position);
            return;
        }

        if (Input.GetMouseButtonDown(0)) BeginPress(Input.mousePosition);
        if (Input.GetMouseButton(0) && !pointerStartedOnUI)
        {
            Vector2 delta = new Vector2(Input.GetAxisRaw("Mouse X"), Input.GetAxisRaw("Mouse Y")) * 12f;
            if (delta.sqrMagnitude > 0f) Drag(delta);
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
        pointerStartedOnUI = PurrMewHud.IsPointerOverHud(p);
        shakeTrackCat = null;
        shakeLastScreenX = p.x;
        // If pressing near a cat already in Pet mode, track left-right shakes for dizzy.
        var cam = GetComponent<Camera>();
        if (cam != null && !pointerStartedOnUI)
        {
            Ray ray = cam.ScreenPointToRay(p);
            if (Physics.Raycast(ray, out RaycastHit hit, 120f))
            {
                var cat = hit.collider.GetComponentInParent<RiggedCatController>();
                if (cat != null && cat.mode == RiggedCatController.CatMode.Pet)
                    shakeTrackCat = cat;
            }
        }
    }

    void Drag(Vector2 delta)
    {
        gliding = false;
        Vector2 cur = Input.touchCount > 0 ? Input.GetTouch(0).position : (Vector2)Input.mousePosition;
        if (shakeTrackCat != null && CatOutfitSystem.Instance != null)
        {
            CatOutfitSystem.Instance.TrackShake(shakeTrackCat, cur.x);
            shakeLastScreenX = cur.x;
        }
        else
        {
            targetYaw += delta.x * rotateSpeed;
            targetPitch = Mathf.Clamp(targetPitch - delta.y * rotateSpeed, minPitch, maxPitch);
        }
        if (Vector2.Distance(cur, pressPos) > 12f * Mathf.Max(1f, Screen.dpi / 160f)) dragged = true;
    }

    void EndPress(Vector2 p)
    {
        if (dragged || Time.unscaledTime - pressTime > 0.42f) return;
        var cam = GetComponent<Camera>();
        if (cam == null) return;
        Ray ray = cam.ScreenPointToRay(p);
        if (Physics.Raycast(ray, out RaycastHit hit, 120f))
        {
            var cat = hit.collider.GetComponentInParent<RiggedCatController>();
            if (cat != null)
            {
                PurrMewHud.SelectAndPetCat(cat);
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
