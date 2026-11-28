using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

public static class UmbralPanoramaExporterEditor
{
    private const string OutputFolderName = "UmbralExport";
    private const string CalibrationRootName = "UmbralCalibration";
    private const float CalibrationDistance = 3f;

    [Serializable]
    private class HotspotData
    {
        public string productId;
        public float yaw;
        public float pitch;
    }

    [Serializable]
    private class SceneExportData
    {
        public string sceneId;
        public int width;
        public int height;
        public List<HotspotData> products = new List<HotspotData>();
    }

    [MenuItem("Umbral/Export Selected Capture Point")]
    private static void ExportSelected()
    {
        UmbralCapturePoint capturePoint = Selection.activeGameObject != null ? Selection.activeGameObject.GetComponent<UmbralCapturePoint>() : null;
        if (capturePoint == null)
        {
            Debug.LogError("Select a GameObject with an UmbralCapturePoint component.");
            return;
        }

        string folder = Path.Combine(Directory.GetParent(Application.dataPath).FullName, OutputFolderName, capturePoint.SceneId);
        Directory.CreateDirectory(folder);

        string imagePath = Path.Combine(folder, $"{capturePoint.SceneId}.jpg");
        File.WriteAllBytes(imagePath, CaptureEquirect(capturePoint));

        SceneExportData data = BuildHotspots(capturePoint);
        string jsonPath = Path.Combine(folder, $"{capturePoint.SceneId}.hotspots.json");
        File.WriteAllText(jsonPath, JsonUtility.ToJson(data, true));

        Debug.Log($"Umbral export ready: {imagePath} and {data.products.Count} product hotspots in {jsonPath}");
        EditorUtility.RevealInFinder(imagePath);
    }

    [MenuItem("Umbral/Create Calibration Markers")]
    private static void CreateCalibrationMarkers()
    {
        UmbralCapturePoint capturePoint = Selection.activeGameObject != null ? Selection.activeGameObject.GetComponent<UmbralCapturePoint>() : null;
        Vector3 origin = capturePoint != null ? capturePoint.transform.position : Vector3.zero;

        GameObject root = new GameObject(CalibrationRootName);
        Undo.RegisterCreatedObjectUndo(root, "Create Umbral calibration markers");
        CreateMarker(root.transform, origin + Vector3.forward * CalibrationDistance, Color.red, "yaw 0");
        CreateMarker(root.transform, origin + Vector3.right * CalibrationDistance, Color.green, "yaw 90");
        CreateMarker(root.transform, origin + Vector3.back * CalibrationDistance, Color.yellow, "yaw 180");
        CreateMarker(root.transform, origin + Vector3.left * CalibrationDistance, Color.blue, "yaw -90");
        CreateMarker(root.transform, origin + Vector3.up * CalibrationDistance, Color.white, "pitch 90");
        Selection.activeGameObject = root;
    }

    private static void CreateMarker(Transform parent, Vector3 position, Color color, string label)
    {
        GameObject marker = GameObject.CreatePrimitive(PrimitiveType.Cube);
        marker.name = label;
        marker.transform.SetParent(parent, true);
        marker.transform.position = position;
        marker.transform.localScale = Vector3.one * 0.4f;
        Renderer renderer = marker.GetComponent<Renderer>();
        Material material = new Material(renderer.sharedMaterial) { color = color };
        renderer.sharedMaterial = material;
    }

    private static byte[] CaptureEquirect(UmbralCapturePoint capturePoint)
    {
        int width = capturePoint.EquirectWidth;
        int height = width / 2;
        int faceSize = Mathf.ClosestPowerOfTwo(width / 4);

        GameObject cameraObject = new GameObject("UmbralCaptureCamera");
        Camera captureCamera = cameraObject.AddComponent<Camera>();
        Camera sourceCamera = Camera.main;
        if (sourceCamera != null) captureCamera.CopyFrom(sourceCamera);
        captureCamera.transform.SetPositionAndRotation(capturePoint.transform.position, Quaternion.identity);
        captureCamera.enabled = false;

        RenderTexture cubemap = new RenderTexture(faceSize, faceSize, 24, RenderTextureFormat.ARGB32) { dimension = UnityEngine.Rendering.TextureDimension.Cube };
        RenderTexture equirect = new RenderTexture(width, height, 0, RenderTextureFormat.ARGB32);
        Texture2D output = new Texture2D(width, height, TextureFormat.RGB24, false);
        RenderTexture previous = RenderTexture.active;

        try
        {
            captureCamera.RenderToCubemap(cubemap, 63, Camera.MonoOrStereoscopicEye.Mono);
            cubemap.ConvertToEquirect(equirect, Camera.MonoOrStereoscopicEye.Mono);
            RenderTexture.active = equirect;
            output.ReadPixels(new Rect(0, 0, width, height), 0, 0);
            output.Apply();
            return output.EncodeToJPG(capturePoint.JpgQuality);
        }
        finally
        {
            RenderTexture.active = previous;
            UnityEngine.Object.DestroyImmediate(output);
            equirect.Release();
            cubemap.Release();
            UnityEngine.Object.DestroyImmediate(equirect);
            UnityEngine.Object.DestroyImmediate(cubemap);
            UnityEngine.Object.DestroyImmediate(cameraObject);
        }
    }

    private static SceneExportData BuildHotspots(UmbralCapturePoint capturePoint)
    {
        SceneExportData data = new SceneExportData
        {
            sceneId = capturePoint.SceneId,
            width = capturePoint.EquirectWidth,
            height = capturePoint.EquirectWidth / 2,
        };
        Vector3 origin = capturePoint.transform.position;

        foreach (UmbralProduct product in UnityEngine.Object.FindObjectsByType<UmbralProduct>(FindObjectsSortMode.None))
        {
            Vector3 direction = (product.VisualCenter - origin).normalized;
            if (direction.sqrMagnitude < Mathf.Epsilon) continue;
            data.products.Add(new HotspotData
            {
                productId = product.ProductId,
                yaw = Mathf.Round(Mathf.Atan2(direction.x, direction.z) * Mathf.Rad2Deg * 10f) / 10f,
                pitch = Mathf.Round(Mathf.Asin(direction.y) * Mathf.Rad2Deg * 10f) / 10f,
            });
        }

        data.products.Sort((left, right) => string.CompareOrdinal(left.productId, right.productId));
        return data;
    }
}
