using UnityEngine;

public class OutfitAnimPivot : MonoBehaviour
{
    public string kind; // "wing" | "antenna" | "swinger"
    public float side = 1f;
    public string axis = "z";
    public float baseVal;
    public float phase;
    public Vector3 baseEulerThree;
}
