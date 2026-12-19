using System.Collections.Generic;
using UnityEngine;

// 1:1 移植 web/js/decor_system.js 的程序化家具与 9 件新绿植/家具网格生成器
// 关键优化（同步任务 1）：所有静态不透明家具与植物均通过顶点色静态合并为 1 个单一 Mesh（1 DrawCall）
public static class DecorMeshBuilder
{
    static Material s_sharedVertexColorMat;
    static Mesh s_unitBox, s_unitCyl, s_unitSphere;

    public static Material GetSharedVertexColorMaterial()
    {
        if (s_sharedVertexColorMat == null)
        {
            Shader sh = Shader.Find("PurrMew/PBRVertexColor");
            if (sh == null) sh = Shader.Find("Standard");
            s_sharedVertexColorMat = new Material(sh);
            s_sharedVertexColorMat.name = "DecorMergedVCMat";
            if (s_sharedVertexColorMat.HasProperty("_UseVertexColor")) s_sharedVertexColorMat.SetFloat("_UseVertexColor", 1f);
            if (s_sharedVertexColorMat.HasProperty("_Glossiness")) s_sharedVertexColorMat.SetFloat("_Glossiness", 0.28f);
            if (s_sharedVertexColorMat.HasProperty("_Metallic")) s_sharedVertexColorMat.SetFloat("_Metallic", 0.04f);
            if (s_sharedVertexColorMat.HasProperty("_Cull")) s_sharedVertexColorMat.SetFloat("_Cull", 2f);
        }
        return s_sharedVertexColorMat;
    }

    static void EnsurePrimitives()
    {
        if (s_unitBox != null) return;
        s_unitBox = ExtractPrimitiveMesh(PrimitiveType.Cube);
        s_unitCyl = ExtractPrimitiveMesh(PrimitiveType.Cylinder);
        s_unitSphere = ExtractPrimitiveMesh(PrimitiveType.Sphere);
    }

    static Mesh ExtractPrimitiveMesh(PrimitiveType pt)
    {
        var tmp = GameObject.CreatePrimitive(pt);
        var m = Object.Instantiate(tmp.GetComponent<MeshFilter>().sharedMesh);
        Object.DestroyImmediate(tmp);
        return m;
    }

    class MeshAccumulator
    {
        readonly List<Vector3> verts = new List<Vector3>(256);
        readonly List<Vector3> norms = new List<Vector3>(256);
        readonly List<Color> cols = new List<Color>(256);
        readonly List<int> tris = new List<int>(512);

        public void Add(Mesh src, Vector3 pos, Quaternion rot, Vector3 scale, Color color)
        {
            var m = Matrix4x4.TRS(pos, rot, scale);
            var nMat = m.inverse.transpose;
            int baseV = verts.Count;
            var sv = src.vertices;
            var sn = src.normals;
            var st = src.triangles;
            for (int i = 0; i < sv.Length; i++)
            {
                verts.Add(m.MultiplyPoint3x4(sv[i]));
                norms.Add(nMat.MultiplyVector(sn[i]).normalized);
                cols.Add(color);
            }
            for (int i = 0; i < st.Length; i++) tris.Add(baseV + st[i]);
        }

        public void Box(Vector3 pos, Vector3 size, Color c, Vector3 euler = default)
        {
            Add(s_unitBox, pos, Quaternion.Euler(euler), size, c);
        }

        public void Cyl(Vector3 pos, float r, float h, Color c, Vector3 euler = default)
        {
            // Unity Cylinder 高 2、半径 0.5
            Add(s_unitCyl, pos, Quaternion.Euler(euler), new Vector3(r * 2f, h * 0.5f, r * 2f), c);
        }

        public void Sphere(Vector3 pos, Vector3 scale, Color c, Vector3 euler = default)
        {
            Add(s_unitSphere, pos, Quaternion.Euler(euler), scale, c);
        }

        public Mesh Build(string name)
        {
            var mesh = new Mesh { name = name };
            if (verts.Count > 65535) mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            mesh.SetVertices(verts);
            mesh.SetNormals(norms);
            mesh.SetColors(cols);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateBounds();
            return mesh;
        }
    }

    static Color Hex(string h) { ColorUtility.TryParseHtmlString(h, out Color c); return c; }

    public static Mesh BuildMergedStaticMesh(string type)
    {
        EnsurePrimitives();
        var a = new MeshAccumulator();

        Color walnut = Hex("#4c2d19"), oak = Hex("#c89d6c"), cream = Hex("#f4ece0"), darkLea = Hex("#252328");
        Color brass = Hex("#d4a85a"), sisal = Hex("#d8be94"), terracotta = Hex("#b96747"), ceramicW = Hex("#eee7dd");
        Color soil = Hex("#3a2a1e"), leafDeep = Hex("#2f6b3a"), leafMid = Hex("#42894a"), leafLight = Hex("#65a867");
        Color sage = Hex("#9bbb92"), blossom = Hex("#f7d560"), narcissusW = Hex("#fffaf0"), warmPink = Hex("#d9a8c4");

        switch (type)
        {
            case "cat_bed":
                a.Cyl(new Vector3(0, 0.06f, 0), 0.36f, 0.12f, cream);
                a.Cyl(new Vector3(0, 0.12f, 0), 0.28f, 0.05f, Hex("#f7d9c4"));
                break;

            case "cat_tree":
                a.Box(new Vector3(0, 0.03f, 0), new Vector3(0.76f, 0.06f, 0.76f), oak);
                a.Cyl(new Vector3(0, 0.45f, 0), 0.065f, 0.84f, sisal);
                a.Cyl(new Vector3(0.22f, 0.26f, 0.18f), 0.048f, 0.46f, sisal);
                a.Box(new Vector3(0, 0.88f, 0), new Vector3(0.54f, 0.05f, 0.46f), cream);
                a.Cyl(new Vector3(0.22f, 0.50f, 0.18f), 0.22f, 0.05f, cream);
                a.Box(new Vector3(-0.18f, 0.25f, -0.16f), new Vector3(0.32f, 0.36f, 0.32f), oak);
                break;

            case "scratch_board":
                a.Box(new Vector3(0, 0.038f, 0), new Vector3(0.64f, 0.076f, 0.34f), Hex("#d4a977"));
                a.Box(new Vector3(0, 0.078f, 0), new Vector3(0.60f, 0.012f, 0.30f), sisal);
                break;

            case "sofa_walnut":
                a.Box(new Vector3(0, 0.18f, 0), new Vector3(2.36f, 0.22f, 0.90f), walnut);
                a.Box(new Vector3(0, 0.36f, 0.05f), new Vector3(2.16f, 0.18f, 0.78f), darkLea);
                a.Box(new Vector3(0, 0.62f, -0.34f), new Vector3(2.24f, 0.44f, 0.20f), darkLea);
                a.Box(new Vector3(-1.12f, 0.44f, 0), new Vector3(0.16f, 0.36f, 0.86f), walnut);
                a.Box(new Vector3(1.12f, 0.44f, 0), new Vector3(0.16f, 0.36f, 0.86f), walnut);
                break;

            case "sofa_cream": // 新家具 1：奶油布艺沙发
                a.Box(new Vector3(0, 0.17f, 0), new Vector3(1.92f, 0.18f, 0.84f), oak);
                a.Box(new Vector3(0, 0.34f, 0.04f), new Vector3(1.76f, 0.20f, 0.74f), cream);
                a.Box(new Vector3(0, 0.58f, -0.30f), new Vector3(1.78f, 0.42f, 0.22f), cream);
                a.Box(new Vector3(-0.88f, 0.42f, 0), new Vector3(0.20f, 0.34f, 0.80f), cream);
                a.Box(new Vector3(0.88f, 0.42f, 0), new Vector3(0.20f, 0.34f, 0.80f), cream);
                a.Sphere(new Vector3(-0.52f, 0.52f, -0.14f), new Vector3(0.32f, 0.28f, 0.16f), Hex("#e7c3a8"));
                a.Sphere(new Vector3(0.52f, 0.52f, -0.14f), new Vector3(0.32f, 0.28f, 0.16f), Hex("#c9d8c5"));
                break;

            case "coffee_walnut": // 新家具 2：胡桃木矮茶几
                a.Box(new Vector3(0, 0.36f, 0), new Vector3(1.06f, 0.055f, 0.58f), walnut);
                a.Box(new Vector3(0, 0.16f, 0), new Vector3(0.92f, 0.03f, 0.46f), oak);
                for (int sx = -1; sx <= 1; sx += 2)
                    for (int sz = -1; sz <= 1; sz += 2)
                        a.Cyl(new Vector3(sx * 0.44f, 0.18f, sz * 0.22f), 0.025f, 0.36f, walnut);
                break;

            case "bookshelf_oak": // 新家具 3：原木落地书架
                a.Box(new Vector3(-0.46f, 0.72f, 0), new Vector3(0.04f, 1.44f, 0.34f), oak);
                a.Box(new Vector3(0.46f, 0.72f, 0), new Vector3(0.04f, 1.44f, 0.34f), oak);
                a.Box(new Vector3(0, 0.72f, -0.16f), new Vector3(0.94f, 1.42f, 0.02f), Hex("#b58958"));
                for (int s = 0; s < 5; s++)
                    a.Box(new Vector3(0, 0.08f + s * 0.33f, 0), new Vector3(0.92f, 0.032f, 0.33f), oak);
                Color[] bookCols = { Hex("#c96b59"), Hex("#5b8a72"), Hex("#6b7aa1"), Hex("#d9a760"), Hex("#9e7bb5") };
                for (int b = 0; b < 10; b++)
                    a.Box(new Vector3(-0.34f + (b % 5) * 0.15f, 0.22f + (b / 5) * 0.33f, 0.02f),
                        new Vector3(0.055f, 0.20f + (b % 3) * 0.02f, 0.18f), bookCols[b % bookCols.Length]);
                break;

            case "tv_cabinet":
                a.Box(new Vector3(0, 0.28f, 0), new Vector3(2.20f, 0.36f, 0.56f), walnut);
                a.Box(new Vector3(0, 0.28f, 0.285f), new Vector3(0.68f, 0.26f, 0.02f), oak);
                for (int sx = -1; sx <= 1; sx += 2)
                    a.Cyl(new Vector3(sx * 0.92f, 0.06f, 0), 0.03f, 0.12f, brass);
                break;

            case "coffee_table":
                a.Cyl(new Vector3(0, 0.36f, 0), 0.50f, 0.05f, walnut);
                a.Cyl(new Vector3(0, 0.18f, 0), 0.05f, 0.36f, brass);
                a.Cyl(new Vector3(0, 0.02f, 0), 0.28f, 0.04f, walnut);
                break;

            case "armchair":
                a.Cyl(new Vector3(0, 0.24f, 0), 0.42f, 0.20f, warmPink);
                a.Box(new Vector3(0, 0.52f, -0.26f), new Vector3(0.68f, 0.42f, 0.18f), warmPink);
                for (int i = 0; i < 4; i++)
                {
                    float ang = i * Mathf.PI * 0.5f + 0.78f;
                    a.Cyl(new Vector3(Mathf.Cos(ang) * 0.28f, 0.08f, Mathf.Sin(ang) * 0.28f), 0.024f, 0.16f, walnut);
                }
                break;

            case "pastel_desk":
                a.Box(new Vector3(0, 0.74f, 0), new Vector3(1.26f, 0.05f, 0.66f), Hex("#e8d5f5"));
                for (int sx = -1; sx <= 1; sx += 2)
                    for (int sz = -1; sz <= 1; sz += 2)
                        a.Cyl(new Vector3(sx * 0.56f, 0.37f, sz * 0.26f), 0.026f, 0.74f, cream);
                a.Box(new Vector3(0, 0.98f, -0.18f), new Vector3(0.56f, 0.34f, 0.04f), Hex("#28233a"));
                break;

            case "floor_lamp":
                a.Cyl(new Vector3(0, 0.025f, 0), 0.20f, 0.05f, brass);
                a.Cyl(new Vector3(0, 0.72f, 0), 0.018f, 1.40f, brass);
                a.Cyl(new Vector3(0, 1.44f, 0), 0.20f, 0.26f, Hex("#fff1d6"));
                break;

            case "neon_cat_lamp":
                a.Cyl(new Vector3(0, 0.03f, 0), 0.16f, 0.06f, Hex("#2a223b"));
                a.Sphere(new Vector3(0, 0.26f, 0), new Vector3(0.32f, 0.28f, 0.28f), Hex("#d48cff"));
                a.Sphere(new Vector3(-0.10f, 0.42f, 0), new Vector3(0.09f, 0.14f, 0.09f), Hex("#e4a8ff"));
                a.Sphere(new Vector3(0.10f, 0.42f, 0), new Vector3(0.09f, 0.14f, 0.09f), Hex("#e4a8ff"));
                break;

            case "plant_fiddle":
            case "plant_monstera": // 新植物 4：龟背竹
                a.Cyl(new Vector3(0, 0.16f, 0), 0.18f, 0.32f, ceramicW);
                a.Cyl(new Vector3(0, 0.30f, 0), 0.16f, 0.03f, soil);
                for (int i = 0; i < 8; i++)
                {
                    float ang = i * 0.785f;
                    float h = 0.48f + (i % 3) * 0.16f;
                    float rad = 0.14f + (i % 2) * 0.10f;
                    a.Cyl(new Vector3(Mathf.Cos(ang) * rad * 0.4f, 0.30f + h * 0.4f, Mathf.Sin(ang) * rad * 0.4f),
                        0.012f, h, leafDeep, new Vector3(Mathf.Sin(ang) * 18f, 0, -Mathf.Cos(ang) * 18f));
                    a.Sphere(new Vector3(Mathf.Cos(ang) * rad, 0.30f + h * 0.85f, Mathf.Sin(ang) * rad),
                        new Vector3(0.24f, 0.035f, 0.30f), (i % 2 == 0) ? leafDeep : leafMid,
                        new Vector3(18f, -ang * Mathf.Rad2Deg, 0));
                }
                break;

            case "plant_pothos": // 新植物 5：垂吊绿萝
                a.Cyl(new Vector3(0, 0.14f, 0), 0.15f, 0.28f, terracotta);
                a.Cyl(new Vector3(0, 0.26f, 0), 0.13f, 0.025f, soil);
                for (int i = 0; i < 14; i++)
                {
                    float ang = i * 0.45f;
                    float droop = (i % 3) * 0.07f;
                    float r = 0.10f + (i % 4) * 0.045f;
                    a.Sphere(new Vector3(Mathf.Cos(ang) * r, 0.34f - droop, Mathf.Sin(ang) * r),
                        new Vector3(0.11f, 0.025f, 0.14f), (i % 2 == 0) ? leafMid : leafLight,
                        new Vector3(24f, ang * Mathf.Rad2Deg, 0));
                }
                break;

            case "plant_succulent": // 新植物 6：多肉组合盆栽
                a.Cyl(new Vector3(0, 0.08f, 0), 0.16f, 0.16f, ceramicW);
                a.Cyl(new Vector3(0, 0.15f, 0), 0.14f, 0.02f, soil);
                for (int ring = 0; ring < 2; ring++)
                {
                    int cnt = ring == 0 ? 6 : 10;
                    float rad = ring == 0 ? 0.045f : 0.095f;
                    float y = ring == 0 ? 0.20f : 0.18f;
                    for (int k = 0; k < cnt; k++)
                    {
                        float ang = k * Mathf.PI * 2f / cnt + ring * 0.3f;
                        a.Sphere(new Vector3(Mathf.Cos(ang) * rad, y, Mathf.Sin(ang) * rad),
                            new Vector3(0.055f, 0.03f, 0.075f), (ring == 0) ? sage : leafLight,
                            new Vector3(25f, -ang * Mathf.Rad2Deg, 0));
                    }
                }
                break;

            case "plant_osmanthus": // 新植物 7：盆栽金桂
                a.Cyl(new Vector3(0, 0.18f, 0), 0.19f, 0.36f, terracotta);
                a.Cyl(new Vector3(0, 0.34f, 0), 0.17f, 0.03f, soil);
                a.Cyl(new Vector3(0, 0.56f, 0), 0.028f, 0.46f, walnut);
                for (int i = 0; i < 12; i++)
                {
                    float ang = i * 0.52f;
                    float y = 0.68f + (i % 4) * 0.11f;
                    float r = 0.08f + (i % 3) * 0.08f;
                    a.Sphere(new Vector3(Mathf.Cos(ang) * r, y, Mathf.Sin(ang) * r),
                        new Vector3(0.18f, 0.12f, 0.18f), (i % 2 == 0) ? leafDeep : leafMid);
                    a.Sphere(new Vector3(Mathf.Cos(ang) * (r + 0.05f), y + 0.04f, Mathf.Sin(ang) * (r + 0.05f)),
                        new Vector3(0.045f, 0.045f, 0.045f), blossom);
                }
                break;

            case "plant_narcissus": // 新植物 8：水培水仙
                a.Cyl(new Vector3(0, 0.07f, 0), 0.18f, 0.14f, Hex("#d8e7ed"));
                a.Cyl(new Vector3(0, 0.12f, 0), 0.15f, 0.02f, Hex("#87c4dc"));
                for (int i = 0; i < 9; i++)
                {
                    float ang = i * 0.7f;
                    float r = 0.05f + (i % 3) * 0.025f;
                    a.Box(new Vector3(Mathf.Cos(ang) * r, 0.28f, Mathf.Sin(ang) * r),
                        new Vector3(0.022f, 0.34f, 0.01f), leafMid, new Vector3(10f, ang * Mathf.Rad2Deg, 0));
                    if (i < 5)
                    {
                        a.Sphere(new Vector3(Mathf.Cos(ang) * (r + 0.02f), 0.44f, Mathf.Sin(ang) * (r + 0.02f)),
                            new Vector3(0.065f, 0.025f, 0.065f), narcissusW);
                        a.Sphere(new Vector3(Mathf.Cos(ang) * (r + 0.02f), 0.455f, Mathf.Sin(ang) * (r + 0.02f)),
                            new Vector3(0.026f, 0.02f, 0.026f), blossom);
                    }
                }
                break;

            case "plant_stand": // 新植物 9：双层原木花架
                for (int sx = -1; sx <= 1; sx += 2)
                    for (int sz = -1; sz <= 1; sz += 2)
                        a.Cyl(new Vector3(sx * 0.22f, 0.38f, sz * 0.16f), 0.018f, 0.76f, oak);
                a.Box(new Vector3(0, 0.26f, 0), new Vector3(0.50f, 0.03f, 0.36f), oak);
                a.Box(new Vector3(0, 0.74f, 0), new Vector3(0.50f, 0.03f, 0.36f), oak);
                a.Cyl(new Vector3(-0.10f, 0.84f, 0), 0.09f, 0.18f, terracotta);
                a.Sphere(new Vector3(-0.10f, 0.98f, 0), new Vector3(0.20f, 0.16f, 0.20f), leafMid);
                a.Cyl(new Vector3(0.11f, 0.35f, 0), 0.08f, 0.15f, ceramicW);
                a.Sphere(new Vector3(0.11f, 0.46f, 0), new Vector3(0.16f, 0.12f, 0.16f), sage);
                break;

            default:
                a.Box(new Vector3(0, 0.25f, 0), new Vector3(0.5f, 0.5f, 0.5f), oak);
                break;
        }

        return a.Build("Decor_" + type);
    }
}
