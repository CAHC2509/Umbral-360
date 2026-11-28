using UnityEngine;

public class UmbralCapturePoint : MonoBehaviour
{
    [Header("Scene")]
    [SerializeField, Tooltip("Scene id in the Umbral tour, for example main-room")] private string sceneId = "scene-1";

    [Header("Output")]
    [SerializeField, Min(1024), Tooltip("Width of the equirectangular image; height is half")] private int equirectWidth = 8192;
    [SerializeField, Range(60, 100)] private int jpgQuality = 92;

    public string SceneId => sceneId;
    public int EquirectWidth => equirectWidth;
    public int JpgQuality => jpgQuality;
}
