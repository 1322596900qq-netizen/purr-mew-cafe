using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text;
using UnityEditor;
using UnityEditor.AssetImporters;
using UnityEngine;
using UnityEngine.Rendering;

// Native Unity ScriptedImporter for Purr Mew Cafe GLB & gzipped GLB (.glbgz) assets (all 11 rooms).
// Supports:
// - Transparent GZip decompression (.glbgz) so every repo asset stays < 10 MB
// - Full glTF node hierarchy (translation / rotation / scale / matrix, RH -> LH conversion)
// - POSITION, NORMAL, COLOR_0, TEXCOORD_0, TEXCOORD_1 (UV1 for Ivan lightmaps)
// - Embedded glTF textures/images (baseColorTexture)
// - PBR metallic/roughness, emissiveStrength, and KHR_materials_transmission glass
[ScriptedImporter(2, new[] { "glb", "glbgz" })]
public class PurrMewGlbImporter : ScriptedImporter
{
    const string OpaqueShaderPath = "Assets/PurrMew/Shaders/PurrMewPBRVertexColor.shader";
    const string GlassShaderPath = "Assets/PurrMew/Shaders/PurrMewPBRGlass.shader";

    public override void OnImportAsset(AssetImportContext ctx)
    {
        ctx.DependsOnSourceAsset(OpaqueShaderPath);
        ctx.DependsOnSourceAsset(GlassShaderPath);

        Shader opaqueShader = AssetDatabase.LoadAssetAtPath<Shader>(OpaqueShaderPath);
        if (opaqueShader == null) opaqueShader = Shader.Find("PurrMew/PBRVertexColor");
        if (opaqueShader == null) opaqueShader = Shader.Find("Standard");

        Shader glassShader = AssetDatabase.LoadAssetAtPath<Shader>(GlassShaderPath);
        if (glassShader == null) glassShader = Shader.Find("PurrMew/PBRGlass");
        if (glassShader == null) glassShader = Shader.Find("Standard");

        byte[] rawBytes = File.ReadAllBytes(ctx.assetPath);
        byte[] bytes = MaybeGunzip(rawBytes);

        if (bytes == null || bytes.Length < 20)
        {
            ctx.LogImportError("GLB file too small: " + ctx.assetPath);
            return;
        }

        uint magic = BitConverter.ToUInt32(bytes, 0);
        if (magic != 0x46546C67) // "glTF"
        {
            ctx.LogImportError("Invalid GLB magic in " + ctx.assetPath);
            return;
        }

        int offset = 12;
        string jsonStr = null;
        byte[] binChunk = null;
        int binOffset = 0;

        while (offset + 8 <= bytes.Length)
        {
            int chunkLen = BitConverter.ToInt32(bytes, offset);
            uint chunkType = BitConverter.ToUInt32(bytes, offset + 4);
            offset += 8;
            if (chunkType == 0x4E4F534A) // JSON
            {
                jsonStr = Encoding.UTF8.GetString(bytes, offset, chunkLen);
            }
            else if (chunkType == 0x004E4942) // BIN
            {
                binChunk = bytes;
                binOffset = offset;
            }
            offset += chunkLen;
        }

        if (string.IsNullOrEmpty(jsonStr))
        {
            ctx.LogImportError("Missing JSON chunk in GLB: " + ctx.assetPath);
            return;
        }

        var root = MiniJson.Parse(jsonStr) as Dictionary<string, object>;
        if (root == null)
        {
            ctx.LogImportError("Failed to parse GLB JSON: " + ctx.assetPath);
            return;
        }

        var bufferViews = GetList(root, "bufferViews");
        var accessors = GetList(root, "accessors");
        var imagesJson = GetList(root, "images");
        var texturesJson = GetList(root, "textures");
        var materialsJson = GetList(root, "materials");
        var meshesJson = GetList(root, "meshes");
        var nodesJson = GetList(root, "nodes");
        var scenesJson = GetList(root, "scenes");

        string assetName = Path.GetFileNameWithoutExtension(ctx.assetPath);
        var rootGo = new GameObject(assetName);

        // 1. Decode embedded glTF images
        var imageTexList = new List<Texture2D>();
        if (imagesJson != null)
        {
            for (int ii = 0; ii < imagesJson.Count; ii++)
            {
                var imgDict = imagesJson[ii] as Dictionary<string, object>;
                Texture2D tex = LoadEmbeddedImage(imgDict, ii, assetName, bufferViews, binChunk, binOffset, ctx);
                imageTexList.Add(tex);
            }
        }

        // 2. Build materials
        var matList = new List<Material>();
        if (materialsJson != null)
        {
            for (int mi = 0; mi < materialsJson.Count; mi++)
            {
                var mDict = materialsJson[mi] as Dictionary<string, object>;
                matList.Add(BuildMaterial(mDict, mi, assetName, opaqueShader, glassShader, texturesJson, imageTexList, ctx));
            }
        }

        // 3. Build Unity Meshes + their material arrays per glTF mesh index
        var builtMeshes = new List<Mesh>();
        var builtMeshMats = new List<Material[]>();
        if (meshesJson != null)
        {
            for (int meshIdx = 0; meshIdx < meshesJson.Count; meshIdx++)
            {
                var meshDict = meshesJson[meshIdx] as Dictionary<string, object>;
                BuildMesh(meshDict, meshIdx, assetName, accessors, bufferViews, binChunk, binOffset,
                    matList, opaqueShader, ctx, out Mesh mesh, out Material[] mats);
                builtMeshes.Add(mesh);
                builtMeshMats.Add(mats);
            }
        }

        // 4. Reconstruct glTF node hierarchy if present (preserves multi-node rooms like bruno/at/gpt6/apt/sooah/ivan/anuj)
        bool builtFromNodes = false;
        if (nodesJson != null && nodesJson.Count > 0)
        {
            int sceneIdx = GetInt(root, "scene", 0);
            List<object> rootNodeIndices = null;
            if (scenesJson != null && sceneIdx >= 0 && sceneIdx < scenesJson.Count)
            {
                var scDict = scenesJson[sceneIdx] as Dictionary<string, object>;
                rootNodeIndices = GetList(scDict, "nodes");
            }
            if (rootNodeIndices != null && rootNodeIndices.Count > 0)
            {
                // Special fast-path: single mesh + single identity node (e.g., Sakura GLBs) -> attach directly on rootGo
                bool singleSimple = (nodesJson.Count == 1 && rootNodeIndices.Count == 1 && builtMeshes.Count == 1);
                if (singleSimple)
                {
                    var nd = nodesJson[0] as Dictionary<string, object>;
                    bool hasXform = nd != null && (nd.ContainsKey("translation") || nd.ContainsKey("rotation") || nd.ContainsKey("scale") || nd.ContainsKey("matrix"));
                    if (!hasXform && builtMeshes[0] != null)
                    {
                        AttachMesh(rootGo, builtMeshes[0], builtMeshMats[0]);
                        builtFromNodes = true;
                    }
                }

                if (!builtFromNodes)
                {
                    var nodeGos = new GameObject[nodesJson.Count];
                    for (int ni = 0; ni < nodesJson.Count; ni++)
                    {
                        var nd = nodesJson[ni] as Dictionary<string, object>;
                        string nName = GetString(nd, "name", assetName + "_node_" + ni);
                        var ngo = new GameObject(nName);
                        ApplyNodeTransform(ngo.transform, nd);
                        int meshIdx = GetInt(nd, "mesh", -1);
                        if (meshIdx >= 0 && meshIdx < builtMeshes.Count && builtMeshes[meshIdx] != null)
                        {
                            AttachMesh(ngo, builtMeshes[meshIdx], builtMeshMats[meshIdx]);
                        }
                        nodeGos[ni] = ngo;
                    }

                    // Link parent -> child
                    for (int ni = 0; ni < nodesJson.Count; ni++)
                    {
                        var nd = nodesJson[ni] as Dictionary<string, object>;
                        var children = GetList(nd, "children");
                        if (children == null) continue;
                        for (int ci = 0; ci < children.Count; ci++)
                        {
                            int childIdx = Convert.ToInt32(children[ci], CultureInfo.InvariantCulture);
                            if (childIdx >= 0 && childIdx < nodeGos.Length)
                            {
                                nodeGos[childIdx].transform.SetParent(nodeGos[ni].transform, false);
                            }
                        }
                    }

                    for (int ri = 0; ri < rootNodeIndices.Count; ri++)
                    {
                        int rIdx = Convert.ToInt32(rootNodeIndices[ri], CultureInfo.InvariantCulture);
                        if (rIdx >= 0 && rIdx < nodeGos.Length)
                        {
                            nodeGos[rIdx].transform.SetParent(rootGo.transform, false);
                        }
                    }
                    builtFromNodes = true;
                }
            }
        }

        // Fallback if no scene/nodes
        if (!builtFromNodes)
        {
            for (int mi = 0; mi < builtMeshes.Count; mi++)
            {
                if (builtMeshes[mi] == null) continue;
                GameObject targetGo = (builtMeshes.Count == 1)
                    ? rootGo
                    : new GameObject(builtMeshes[mi].name);
                if (targetGo != rootGo) targetGo.transform.SetParent(rootGo.transform, false);
                AttachMesh(targetGo, builtMeshes[mi], builtMeshMats[mi]);
            }
        }

        ctx.AddObjectToAsset("root", rootGo);
        ctx.SetMainObject(rootGo);
    }

    static byte[] MaybeGunzip(byte[] raw)
    {
        if (raw == null || raw.Length < 2) return raw;
        if (raw[0] == 0x1F && raw[1] == 0x8B)
        {
            using (var ms = new MemoryStream(raw))
            using (var gz = new GZipStream(ms, CompressionMode.Decompress))
            using (var outMs = new MemoryStream())
            {
                gz.CopyTo(outMs);
                return outMs.ToArray();
            }
        }
        return raw;
    }

    static void AttachMesh(GameObject go, Mesh mesh, Material[] mats)
    {
        var mf = go.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = go.AddComponent<MeshRenderer>();
        mr.sharedMaterials = mats;
        mr.shadowCastingMode = ShadowCastingMode.On;
        mr.receiveShadows = true;
    }

    static void ApplyNodeTransform(Transform tf, Dictionary<string, object> nd)
    {
        if (nd == null) return;
        var matArr = GetList(nd, "matrix");
        if (matArr != null && matArr.Count == 16)
        {
            // glTF column-major 4x4 matrix M -> Unity LH M' = Sx * M * Sx where Sx = diag(-1,1,1)
            var m = new Matrix4x4();
            for (int col = 0; col < 4; col++)
            {
                for (int row = 0; row < 4; row++)
                {
                    float val = ToFloat(matArr[col * 4 + row]);
                    if ((row == 0) ^ (col == 0)) val = -val;
                    m[row, col] = val;
                }
            }
            Vector3 pos = new Vector3(m.m03, m.m13, m.m23);
            Vector3 col0 = new Vector3(m.m00, m.m10, m.m20);
            Vector3 col1 = new Vector3(m.m01, m.m11, m.m21);
            Vector3 col2 = new Vector3(m.m02, m.m12, m.m22);
            float sx = col0.magnitude;
            float sy = col1.magnitude;
            float sz = col2.magnitude;
            if (Vector3.Dot(Vector3.Cross(col0, col1), col2) < 0f) sz = -sz;
            if (sx > 1e-6f) col0 /= sx;
            if (sy > 1e-6f) col1 /= sy;
            if (Mathf.Abs(sz) > 1e-6f) col2 /= sz;
            var rm = Matrix4x4.identity;
            rm.SetColumn(0, new Vector4(col0.x, col0.y, col0.z, 0));
            rm.SetColumn(1, new Vector4(col1.x, col1.y, col1.z, 0));
            rm.SetColumn(2, new Vector4(col2.x, col2.y, col2.z, 0));
            tf.localPosition = pos;
            tf.localRotation = rm.rotation;
            tf.localScale = new Vector3(sx, sy, sz);
            return;
        }

        var t = GetList(nd, "translation");
        if (t != null && t.Count >= 3)
        {
            tf.localPosition = new Vector3(-ToFloat(t[0]), ToFloat(t[1]), ToFloat(t[2]));
        }
        var r = GetList(nd, "rotation");
        if (r != null && r.Count >= 4)
        {
            // Sx * R * Sx flips q.y and q.z
            tf.localRotation = new Quaternion(ToFloat(r[0]), -ToFloat(r[1]), -ToFloat(r[2]), ToFloat(r[3]));
        }
        var s = GetList(nd, "scale");
        if (s != null && s.Count >= 3)
        {
            tf.localScale = new Vector3(ToFloat(s[0]), ToFloat(s[1]), ToFloat(s[2]));
        }
    }

    static Texture2D LoadEmbeddedImage(
        Dictionary<string, object> imgDict, int idx, string assetName,
        List<object> bufferViews, byte[] binChunk, int binOffset, AssetImportContext ctx)
    {
        if (imgDict == null) return null;
        byte[] imgBytes = null;
        if (imgDict.ContainsKey("bufferView") && bufferViews != null && binChunk != null)
        {
            int bvIdx = GetInt(imgDict, "bufferView", -1);
            if (bvIdx >= 0 && bvIdx < bufferViews.Count)
            {
                var bv = bufferViews[bvIdx] as Dictionary<string, object>;
                int off = binOffset + GetInt(bv, "byteOffset", 0);
                int len = GetInt(bv, "byteLength", 0);
                if (len > 0 && off + len <= binChunk.Length)
                {
                    imgBytes = new byte[len];
                    Buffer.BlockCopy(binChunk, off, imgBytes, 0, len);
                }
            }
        }
        else if (imgDict.ContainsKey("uri"))
        {
            string uri = GetString(imgDict, "uri", "");
            int comma = uri.IndexOf(',');
            if (uri.StartsWith("data:") && comma > 0)
            {
                try { imgBytes = Convert.FromBase64String(uri.Substring(comma + 1)); }
                catch { imgBytes = null; }
            }
        }
        if (imgBytes == null || imgBytes.Length == 0) return null;

        var tex = new Texture2D(2, 2, TextureFormat.RGBA32, true, false);
        tex.name = assetName + "_tex_" + idx;
        if (tex.LoadImage(imgBytes, false))
        {
            tex.wrapMode = TextureWrapMode.Repeat;
            ctx.AddObjectToAsset("tex_" + idx, tex);
            return tex;
        }
        UnityEngine.Object.DestroyImmediate(tex);
        return null;
    }

    static void BuildMesh(
        Dictionary<string, object> meshDict, int meshIdx, string assetName,
        List<object> accessors, List<object> bufferViews, byte[] binChunk, int binOffset,
        List<Material> matList, Shader opaqueShader, AssetImportContext ctx,
        out Mesh outMesh, out Material[] outMats)
    {
        outMesh = null;
        outMats = Array.Empty<Material>();
        var primitives = GetList(meshDict, "primitives");
        if (primitives == null || primitives.Count == 0) return;

        var allPos = new List<Vector3>();
        var allNrm = new List<Vector3>();
        var allCol = new List<Color>();
        var allUv0 = new List<Vector2>();
        var allUv1 = new List<Vector2>();
        var submeshIndices = new List<int[]>();
        var submeshMats = new List<Material>();
        bool anyColor0 = false, anyNormal = false, anyUv0 = false, anyUv1 = false;

        for (int pi = 0; pi < primitives.Count; pi++)
        {
            var pDict = primitives[pi] as Dictionary<string, object>;
            var attrs = GetDict(pDict, "attributes");
            if (attrs != null)
            {
                if (attrs.ContainsKey("COLOR_0")) anyColor0 = true;
                if (attrs.ContainsKey("NORMAL")) anyNormal = true;
                if (attrs.ContainsKey("TEXCOORD_0")) anyUv0 = true;
                if (attrs.ContainsKey("TEXCOORD_1")) anyUv1 = true;
            }
        }

        for (int pi = 0; pi < primitives.Count; pi++)
        {
            var pDict = primitives[pi] as Dictionary<string, object>;
            var attrs = GetDict(pDict, "attributes");
            if (attrs == null || !attrs.ContainsKey("POSITION")) continue;

            int baseVert = allPos.Count;
            int posAccIdx = GetInt(attrs, "POSITION", -1);
            Vector3[] pos = ReadVec3(accessors, bufferViews, binChunk, binOffset, posAccIdx, negateX: true);
            int vCount = pos.Length;
            allPos.AddRange(pos);

            if (anyNormal)
            {
                if (attrs.ContainsKey("NORMAL"))
                {
                    int nrmAccIdx = GetInt(attrs, "NORMAL", -1);
                    Vector3[] nrm = ReadVec3(accessors, bufferViews, binChunk, binOffset, nrmAccIdx, negateX: true);
                    for (int i = 0; i < nrm.Length; i++) nrm[i] = nrm[i].normalized;
                    allNrm.AddRange(nrm);
                }
                else
                {
                    for (int i = 0; i < vCount; i++) allNrm.Add(Vector3.up);
                }
            }

            if (anyColor0)
            {
                if (attrs.ContainsKey("COLOR_0"))
                {
                    int colAccIdx = GetInt(attrs, "COLOR_0", -1);
                    allCol.AddRange(ReadColor(accessors, bufferViews, binChunk, binOffset, colAccIdx));
                }
                else
                {
                    for (int i = 0; i < vCount; i++) allCol.Add(Color.white);
                }
            }

            if (anyUv0)
            {
                if (attrs.ContainsKey("TEXCOORD_0"))
                {
                    int uvAccIdx = GetInt(attrs, "TEXCOORD_0", -1);
                    allUv0.AddRange(ReadVec2Uv(accessors, bufferViews, binChunk, binOffset, uvAccIdx));
                }
                else
                {
                    for (int i = 0; i < vCount; i++) allUv0.Add(Vector2.zero);
                }
            }

            if (anyUv1)
            {
                if (attrs.ContainsKey("TEXCOORD_1"))
                {
                    int uv1AccIdx = GetInt(attrs, "TEXCOORD_1", -1);
                    allUv1.AddRange(ReadVec2Uv(accessors, bufferViews, binChunk, binOffset, uv1AccIdx));
                }
                else if (anyUv0 && allUv0.Count >= baseVert + vCount)
                {
                    for (int i = 0; i < vCount; i++) allUv1.Add(allUv0[baseVert + i]);
                }
                else
                {
                    for (int i = 0; i < vCount; i++) allUv1.Add(Vector2.zero);
                }
            }

            int[] tris;
            if (pDict.ContainsKey("indices"))
            {
                int idxAccIdx = GetInt(pDict, "indices", -1);
                tris = ReadIndices(accessors, bufferViews, binChunk, binOffset, idxAccIdx, baseVert);
            }
            else
            {
                tris = new int[vCount];
                for (int i = 0; i < vCount; i++) tris[i] = baseVert + i;
            }

            // Flip winding because negating X mirrors handedness (RH -> LH)
            for (int i = 0; i + 2 < tris.Length; i += 3)
            {
                int tmp = tris[i + 1];
                tris[i + 1] = tris[i + 2];
                tris[i + 2] = tmp;
            }

            submeshIndices.Add(tris);

            int matIdx = GetInt(pDict, "material", -1);
            Material mat;
            if (matIdx >= 0 && matIdx < matList.Count)
            {
                mat = matList[matIdx];
            }
            else
            {
                mat = new Material(opaqueShader);
                mat.name = assetName + "_default_" + meshIdx + "_" + pi;
                mat.SetFloat("_UseVertexColor", anyColor0 ? 1f : 0f);
                ctx.AddObjectToAsset("mat_def_" + meshIdx + "_" + pi, mat);
            }
            if (anyColor0 && mat.HasProperty("_UseVertexColor"))
            {
                mat.SetFloat("_UseVertexColor", 1f);
            }
            submeshMats.Add(mat);
        }

        if (allPos.Count == 0) return;

        var mesh = new Mesh();
        string mName = GetString(meshDict, "name", assetName + "_" + meshIdx);
        mesh.name = mName;
        if (allPos.Count > 65535) mesh.indexFormat = IndexFormat.UInt32;
        mesh.SetVertices(allPos);
        if (anyNormal && allNrm.Count == allPos.Count) mesh.SetNormals(allNrm);
        if (anyColor0 && allCol.Count == allPos.Count) mesh.SetColors(allCol);
        if (anyUv0 && allUv0.Count == allPos.Count) mesh.SetUVs(0, allUv0);
        if (anyUv1 && allUv1.Count == allPos.Count) mesh.SetUVs(1, allUv1);

        mesh.subMeshCount = submeshIndices.Count;
        for (int si = 0; si < submeshIndices.Count; si++)
        {
            mesh.SetTriangles(submeshIndices[si], si);
        }
        if (!anyNormal) mesh.RecalculateNormals();
        mesh.RecalculateBounds();

        ctx.AddObjectToAsset("mesh_" + meshIdx, mesh);
        outMesh = mesh;
        outMats = submeshMats.ToArray();
    }

    static Material BuildMaterial(
        Dictionary<string, object> mDict, int index, string assetName,
        Shader opaqueShader, Shader glassShader,
        List<object> texturesJson, List<Texture2D> imageTexList,
        AssetImportContext ctx)
    {
        string matName = GetString(mDict, "name", assetName + "_mat_" + index);
        float br = 1f, bg = 1f, bb = 1f, ba = 1f;
        float metallic = 0f;
        float roughness = 0.85f;
        float transmission = 0f;
        float emissiveStrength = 1f;
        float er = 0f, eg = 0f, eb = 0f;
        Texture2D baseTex = null;

        if (mDict != null)
        {
            var pbr = GetDict(mDict, "pbrMetallicRoughness");
            if (pbr != null)
            {
                var bcf = GetList(pbr, "baseColorFactor");
                if (bcf != null && bcf.Count >= 3)
                {
                    br = ToFloat(bcf[0]);
                    bg = ToFloat(bcf[1]);
                    bb = ToFloat(bcf[2]);
                    if (bcf.Count >= 4) ba = ToFloat(bcf[3]);
                }
                metallic = GetFloat(pbr, "metallicFactor", 0f);
                roughness = GetFloat(pbr, "roughnessFactor", 0.85f);

                var bct = GetDict(pbr, "baseColorTexture");
                if (bct != null && texturesJson != null)
                {
                    int texIdx = GetInt(bct, "index", -1);
                    if (texIdx >= 0 && texIdx < texturesJson.Count)
                    {
                        var td = texturesJson[texIdx] as Dictionary<string, object>;
                        int srcIdx = GetInt(td, "source", -1);
                        if (srcIdx >= 0 && srcIdx < imageTexList.Count) baseTex = imageTexList[srcIdx];
                    }
                }
            }

            var em = GetList(mDict, "emissiveFactor");
            if (em != null && em.Count >= 3)
            {
                er = ToFloat(em[0]);
                eg = ToFloat(em[1]);
                eb = ToFloat(em[2]);
            }

            var exts = GetDict(mDict, "extensions");
            if (exts != null)
            {
                var tr = GetDict(exts, "KHR_materials_transmission");
                if (tr != null) transmission = GetFloat(tr, "transmissionFactor", 0f);

                var es = GetDict(exts, "KHR_materials_emissive_strength");
                if (es != null) emissiveStrength = GetFloat(es, "emissiveStrength", 1f);
            }
        }

        string alphaMode = GetString(mDict, "alphaMode", "OPAQUE");
        bool isGlass = transmission > 0.05f || (alphaMode == "BLEND" && ba < 0.92f);

        Material mat;
        if (isGlass)
        {
            mat = new Material(glassShader);
            mat.name = matName;
            Color srgb = new Color(br, bg, bb, 1f).gamma;
            srgb.a = transmission > 0.05f ? Mathf.Clamp(1.0f - transmission * 0.72f, 0.24f, 0.72f) : Mathf.Clamp(ba, 0.15f, 0.88f);
            mat.SetColor("_Color", srgb);
            mat.SetFloat("_Metallic", metallic);
            mat.SetFloat("_Glossiness", Mathf.Clamp01(1.0f - roughness));
            mat.SetFloat("_Cull", 0f);
        }
        else
        {
            mat = new Material(opaqueShader);
            mat.name = matName;
            Color srgb = new Color(br, bg, bb, 1f).gamma;
            srgb.a = ba;
            mat.SetColor("_Color", srgb);
            if (baseTex != null) mat.SetTexture("_MainTex", baseTex);
            mat.SetFloat("_Metallic", metallic);
            mat.SetFloat("_Glossiness", Mathf.Clamp01(1.0f - roughness));
            mat.SetFloat("_UseVertexColor", 0f);
            mat.SetFloat("_FlipBackNormal", 1f);
            mat.SetFloat("_Cull", 0f);

            if (er > 0.001f || eg > 0.001f || eb > 0.001f)
            {
                float gain = Mathf.Pow(Mathf.Max(0.01f, emissiveStrength), 1f / 2.2f);
                Color emSrgb = new Color(er, eg, eb, 1f).gamma;
                mat.SetColor("_EmissionColor", new Color(emSrgb.r * gain, emSrgb.g * gain, emSrgb.b * gain, 1f));
            }
        }

        ctx.AddObjectToAsset("mat_" + index + "_" + matName, mat);
        return mat;
    }

    static Vector3[] ReadVec3(List<object> accessors, List<object> bufferViews, byte[] bin, int binOff, int accIdx, bool negateX)
    {
        var acc = accessors[accIdx] as Dictionary<string, object>;
        var bv = bufferViews[GetInt(acc, "bufferView", 0)] as Dictionary<string, object>;
        int count = GetInt(acc, "count", 0);
        int off = binOff + GetInt(bv, "byteOffset", 0) + GetInt(acc, "byteOffset", 0);
        int stride = GetInt(bv, "byteStride", 12);
        var res = new Vector3[count];
        for (int i = 0; i < count; i++)
        {
            int o = off + i * stride;
            float x = BitConverter.ToSingle(bin, o);
            float y = BitConverter.ToSingle(bin, o + 4);
            float z = BitConverter.ToSingle(bin, o + 8);
            res[i] = new Vector3(negateX ? -x : x, y, z);
        }
        return res;
    }

    static Vector2[] ReadVec2Uv(List<object> accessors, List<object> bufferViews, byte[] bin, int binOff, int accIdx)
    {
        var acc = accessors[accIdx] as Dictionary<string, object>;
        var bv = bufferViews[GetInt(acc, "bufferView", 0)] as Dictionary<string, object>;
        int count = GetInt(acc, "count", 0);
        int compType = GetInt(acc, "componentType", 5126);
        int elemBytes = (compType == 5126) ? 4 : (compType == 5123 ? 2 : 1);
        int off = binOff + GetInt(bv, "byteOffset", 0) + GetInt(acc, "byteOffset", 0);
        int stride = GetInt(bv, "byteStride", 2 * elemBytes);
        var res = new Vector2[count];
        for (int i = 0; i < count; i++)
        {
            int o = off + i * stride;
            float u = 0f, v = 0f;
            if (compType == 5126)
            {
                u = BitConverter.ToSingle(bin, o);
                v = BitConverter.ToSingle(bin, o + 4);
            }
            else if (compType == 5123)
            {
                u = BitConverter.ToUInt16(bin, o) / 65535f;
                v = BitConverter.ToUInt16(bin, o + 2) / 65535f;
            }
            else if (compType == 5121)
            {
                u = bin[o] / 255f;
                v = bin[o + 1] / 255f;
            }
            // Flip V: glTF UV (0,0)=top-left, Unity Texture2D (0,0)=bottom-left
            res[i] = new Vector2(u, 1f - v);
        }
        return res;
    }

    static Color[] ReadColor(List<object> accessors, List<object> bufferViews, byte[] bin, int binOff, int accIdx)
    {
        var acc = accessors[accIdx] as Dictionary<string, object>;
        var bv = bufferViews[GetInt(acc, "bufferView", 0)] as Dictionary<string, object>;
        int count = GetInt(acc, "count", 0);
        int compType = GetInt(acc, "componentType", 5126);
        string type = GetString(acc, "type", "VEC4");
        int comps = (type == "VEC3") ? 3 : 4;
        int elemBytes = (compType == 5126) ? 4 : (compType == 5123 ? 2 : 1);
        int off = binOff + GetInt(bv, "byteOffset", 0) + GetInt(acc, "byteOffset", 0);
        int stride = GetInt(bv, "byteStride", comps * elemBytes);

        var res = new Color[count];
        for (int i = 0; i < count; i++)
        {
            int o = off + i * stride;
            float r = 1f, g = 1f, b = 1f, a = 1f;
            if (compType == 5126)
            {
                r = BitConverter.ToSingle(bin, o);
                g = BitConverter.ToSingle(bin, o + 4);
                b = BitConverter.ToSingle(bin, o + 8);
                if (comps == 4) a = BitConverter.ToSingle(bin, o + 12);
            }
            else if (compType == 5123)
            {
                r = BitConverter.ToUInt16(bin, o) / 65535f;
                g = BitConverter.ToUInt16(bin, o + 2) / 65535f;
                b = BitConverter.ToUInt16(bin, o + 4) / 65535f;
                if (comps == 4) a = BitConverter.ToUInt16(bin, o + 6) / 65535f;
            }
            else if (compType == 5121)
            {
                r = bin[o] / 255f;
                g = bin[o + 1] / 255f;
                b = bin[o + 2] / 255f;
                if (comps == 4) a = bin[o + 3] / 255f;
            }
            res[i] = new Color(r, g, b, a);
        }
        return res;
    }

    static int[] ReadIndices(List<object> accessors, List<object> bufferViews, byte[] bin, int binOff, int accIdx, int baseVert)
    {
        var acc = accessors[accIdx] as Dictionary<string, object>;
        var bv = bufferViews[GetInt(acc, "bufferView", 0)] as Dictionary<string, object>;
        int count = GetInt(acc, "count", 0);
        int compType = GetInt(acc, "componentType", 5123);
        int off = binOff + GetInt(bv, "byteOffset", 0) + GetInt(acc, "byteOffset", 0);
        var res = new int[count];
        if (compType == 5123)
        {
            for (int i = 0; i < count; i++) res[i] = baseVert + BitConverter.ToUInt16(bin, off + i * 2);
        }
        else if (compType == 5125)
        {
            for (int i = 0; i < count; i++) res[i] = baseVert + (int)BitConverter.ToUInt32(bin, off + i * 4);
        }
        else
        {
            for (int i = 0; i < count; i++) res[i] = baseVert + bin[off + i];
        }
        return res;
    }

    static Dictionary<string, object> GetDict(Dictionary<string, object> d, string k)
    {
        if (d != null && d.TryGetValue(k, out object v)) return v as Dictionary<string, object>;
        return null;
    }
    static List<object> GetList(Dictionary<string, object> d, string k)
    {
        if (d != null && d.TryGetValue(k, out object v)) return v as List<object>;
        return null;
    }
    static string GetString(Dictionary<string, object> d, string k, string def)
    {
        if (d != null && d.TryGetValue(k, out object v) && v is string s) return s;
        return def;
    }
    static int GetInt(Dictionary<string, object> d, string k, int def)
    {
        if (d != null && d.TryGetValue(k, out object v) && v != null) return Convert.ToInt32(v, CultureInfo.InvariantCulture);
        return def;
    }
    static float GetFloat(Dictionary<string, object> d, string k, float def)
    {
        if (d != null && d.TryGetValue(k, out object v) && v != null) return ToFloat(v);
        return def;
    }
    static float ToFloat(object v)
    {
        return Convert.ToSingle(v, CultureInfo.InvariantCulture);
    }

    static class MiniJson
    {
        public static object Parse(string s)
        {
            int idx = 0;
            return ParseValue(s, ref idx);
        }
        static void SkipWs(string s, ref int i) { while (i < s.Length && char.IsWhiteSpace(s[i])) i++; }
        static object ParseValue(string s, ref int i)
        {
            SkipWs(s, ref i);
            if (i >= s.Length) return null;
            char c = s[i];
            if (c == '{') return ParseObj(s, ref i);
            if (c == '[') return ParseArr(s, ref i);
            if (c == '"') return ParseStr(s, ref i);
            if (c == 't') { i += 4; return true; }
            if (c == 'f') { i += 5; return false; }
            if (c == 'n') { i += 4; return null; }
            return ParseNum(s, ref i);
        }
        static Dictionary<string, object> ParseObj(string s, ref int i)
        {
            var d = new Dictionary<string, object>();
            i++;
            while (i < s.Length)
            {
                SkipWs(s, ref i);
                if (i < s.Length && s[i] == '}') { i++; break; }
                string key = ParseStr(s, ref i);
                SkipWs(s, ref i);
                if (i < s.Length && s[i] == ':') i++;
                d[key] = ParseValue(s, ref i);
                SkipWs(s, ref i);
                if (i < s.Length && s[i] == ',') i++;
            }
            return d;
        }
        static List<object> ParseArr(string s, ref int i)
        {
            var list = new List<object>();
            i++;
            while (i < s.Length)
            {
                SkipWs(s, ref i);
                if (i < s.Length && s[i] == ']') { i++; break; }
                list.Add(ParseValue(s, ref i));
                SkipWs(s, ref i);
                if (i < s.Length && s[i] == ',') i++;
            }
            return list;
        }
        static string ParseStr(string s, ref int i)
        {
            var sb = new StringBuilder();
            i++;
            while (i < s.Length)
            {
                char c = s[i++];
                if (c == '"') break;
                if (c == '\\' && i < s.Length)
                {
                    char e = s[i++];
                    switch (e)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (i + 4 <= s.Length)
                            {
                                sb.Append((char)Convert.ToInt32(s.Substring(i, 4), 16));
                                i += 4;
                            }
                            break;
                        default: sb.Append(e); break;
                    }
                }
                else sb.Append(c);
            }
            return sb.ToString();
        }
        static double ParseNum(string s, ref int i)
        {
            int start = i;
            while (i < s.Length)
            {
                char c = s[i];
                if ((c >= '0' && c <= '9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E') i++;
                else break;
            }
            return double.Parse(s.Substring(start, i - start), CultureInfo.InvariantCulture);
        }
    }
}
