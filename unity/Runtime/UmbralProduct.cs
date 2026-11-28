using UnityEngine;

public class UmbralProduct : MonoBehaviour
{
    [Header("Catalog")]
    [SerializeField, Tooltip("Product id in the Umbral catalog, for example cl-sofa-lino")] private string productId;

    [Header("Bounds")]
    [SerializeField, Tooltip("Renderer used to find the visual center of the product")] private Renderer targetRenderer;

    public string ProductId => productId;

    public Vector3 VisualCenter => targetRenderer != null ? targetRenderer.bounds.center : transform.position;

    private void Reset()
    {
        targetRenderer = GetComponentInChildren<Renderer>();
    }
}
