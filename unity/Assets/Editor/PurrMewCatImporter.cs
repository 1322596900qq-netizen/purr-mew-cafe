using System;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEditor.AssetImporters;
using UnityEngine;
using UnityEngine.Rendering;

// Ensures HD cat face textures import with Clamp wrap mode, sRGB color, and Aniso 4.
public class PurrMewTexturePostprocessor : AssetPostprocessor
{
    void OnPreprocessTexture()
    {
        if (assetPath.Replace('\\', '/').Contains("Assets/PurrMew/Cats/Textures/"))
        {
            var ti = (TextureImporter)assetImporter;
            ti.sRGBTexture = true;
            ti.wrapMode = TextureWrapMode.Clamp;
            ti.anisoLevel = 4;
            ti.mipmapEnabled = true;
            ti.maxTextureSize = 512;
        }
    }
}

// Native Unity ScriptedImporter for Purr Mew Cafe high-poly rigged cats (.pmcat).
// Imports the exact 21,006-vert, 42,000-tri body mesh (HD Face UV + vertex-colored body),
// 22-bone anatomical skeleton, 4 pose-space corrective blendshapes (sleep/groom/scratch/eat),
// and 12,000 solid velvet fur tuft blades (36,000 verts, 12,000 tris) skinned to the same skeleton.
[ScriptedImporter(1, "pmcat")]
public class PurrMewCatImporter : ScriptedImporter
{
    const string OpaqueShaderPath = "Assets/PurrMew/Shaders/PurrMewPBRVertexColor.shader";
    static readonly string[] MorphNames = { "sleep", "groom", "scratch", "eat" };

    [Serializable]
    class SkinMeta
    {
        public string key;
        public string displayName;
        public string faceOpenAsset;
        public string faceClosedAsset;
        public string baseAsset;
    }

    [Serializable]
    class BoneMeta
    {
        public string name;
        public int parent;
        public float px;
        public float py;
        public float pz;
    }

    [Serializable]
    class BaseMeta
    {
        public int verts;
        public int tris;
        public int hdFaceTris;
        public int bodyTris;
        public float posScale;
        public float maxFurLen;
        public int morphCount;
        public int furCount;
        public float furScale;
        public int furMorphCount;
        public BoneMeta[] bones;
    }

    static byte[] ReadBlock(BinaryReader br)
    {
        int len = br.ReadInt32();
        return len > 0 ? br.ReadBytes(len) : Array.Empty<byte>();
    }

    public override void OnImportAsset(AssetImportContext ctx)
    {
        ctx.DependsOnSourceAsset(OpaqueShaderPath);

        SkinMeta skinMeta;
        byte[] skinBodyRgb, skinFurRoot, skinFurTip;
        using (var fs = File.OpenRead(ctx.assetPath))
        using (var br = new BinaryReader(fs))
        {
            string magic = Encoding.ASCII.GetString(br.ReadBytes(4));
            if (magic != "PMCT")
            {
                ctx.LogImportError("Invalid PMCT header: " + ctx.assetPath);
                return;
            }
            skinMeta = JsonUtility.FromJson<SkinMeta>(Encoding.UTF8.GetString(ReadBlock(br)));
            skinBodyRgb = ReadBlock(br);
            skinFurRoot = ReadBlock(br);
            skinFurTip = ReadBlock(br);
        }

        ctx.DependsOnSourceAsset(skinMeta.baseAsset);
        ctx.DependsOnSourceAsset(skinMeta.faceOpenAsset);
        ctx.DependsOnSourceAsset(skinMeta.faceClosedAsset);

        if (!File.Exists(skinMeta.baseAsset))
        {
            ctx.LogImportError("Missing cat base asset: " + skinMeta.baseAsset);
            return;
        }

        BaseMeta baseMeta;
        byte[] baseRaw, baseMorph, furRaw, furMorph;
        using (var fs = File.OpenRead(skinMeta.baseAsset))
        using (var br = new BinaryReader(fs))
        {
            string magic = Encoding.ASCII.GetString(br.ReadBytes(4));
            if (magic != "PMCB")
            {
                ctx.LogImportError("Invalid PMCB header: " + skinMeta.baseAsset);
                return;
            }
            baseMeta = JsonUtility.FromJson<BaseMeta>(Encoding.UTF8.GetString(ReadBlock(br)));
            baseRaw = ReadBlock(br);
            baseMorph = ReadBlock(br);
            furRaw = ReadBlock(br);
            furMorph = ReadBlock(br);
        }

        Shader shader = AssetDatabase.LoadAssetAtPath<Shader>(OpaqueShaderPath);
        if (shader == null) shader = Shader.Find("PurrMew/PBRVertexColor");
        if (shader == null) shader = Shader.Find("Standard");

        Texture2D faceOpenTex = AssetDatabase.LoadAssetAtPath<Texture2D>(skinMeta.faceOpenAsset);

        // 1. Decode Body Mesh (21,006 verts, 42,000 tris)
        int V = baseMeta.verts;
        int T = baseMeta.tris;
        float posScale = baseMeta.posScale;

        var positions = new Vector3[V];
        var normals = new Vector3[V];
        var colors = new Color[V];
        var uvs = new Vector2[V];
        var boneWeights = new BoneWeight[V];

        int off = 0;
        for (int i = 0; i < V; i++)
        {
            float x = BitConverter.ToInt16(baseRaw, off) / posScale; off += 2;
            float y = BitConverter.ToInt16(baseRaw, off) / posScale; off += 2;
            float z = BitConverter.ToInt16(baseRaw, off) / posScale; off += 2;
            positions[i] = new Vector3(-x, y, z);
        }
        for (int i = 0; i < V; i++)
        {
            float nx = (sbyte)baseRaw[off++] / 127f;
            float ny = (sbyte)baseRaw[off++] / 127f;
            float nz = (sbyte)baseRaw[off++] / 127f;
            Vector3 n = new Vector3(-nx, ny, nz);
            normals[i] = n.sqrMagnitude > 1e-6f ? n.normalized : Vector3.up;
        }
        bool hasSkinBody = skinBodyRgb != null && skinBodyRgb.Length == V * 3;
        for (int i = 0; i < V; i++)
        {
            byte rRaw = baseRaw[off++];
            byte gRaw = baseRaw[off++];
            byte bRaw = baseRaw[off++];
            float r = Mathf.Pow((hasSkinBody ? skinBodyRgb[i * 3] : rRaw) / 255f, 2.2f);
            float g = Mathf.Pow((hasSkinBody ? skinBodyRgb[i * 3 + 1] : gRaw) / 255f, 2.2f);
            float b = Mathf.Pow((hasSkinBody ? skinBodyRgb[i * 3 + 2] : bRaw) / 255f, 2.2f);
            colors[i] = new Color(r, g, b, 1f);
        }
        for (int i = 0; i < V; i++)
        {
            float u = BitConverter.ToUInt16(baseRaw, off) / 65535f; off += 2;
            float v = BitConverter.ToUInt16(baseRaw, off) / 65535f; off += 2;
            uvs[i] = new Vector2(u, v);
        }
        // Skip furLens (V bytes)
        off += V;

        int idxStart = off;
        off += V * 4;
        int wgtStart = off;
        off += V * 4;

        for (int i = 0; i < V; i++)
        {
            int bi0 = baseRaw[idxStart + i * 4];
            int bi1 = baseRaw[idxStart + i * 4 + 1];
            int bi2 = baseRaw[idxStart + i * 4 + 2];
            int bi3 = baseRaw[idxStart + i * 4 + 3];
            float w0 = baseRaw[wgtStart + i * 4] / 255f;
            float w1 = baseRaw[wgtStart + i * 4 + 1] / 255f;
            float w2 = baseRaw[wgtStart + i * 4 + 2] / 255f;
            float w3 = baseRaw[wgtStart + i * 4 + 3] / 255f;
            float sum = w0 + w1 + w2 + w3;
            if (sum > 1e-5f)
            {
                float inv = 1f / sum;
                w0 *= inv; w1 *= inv; w2 *= inv; w3 *= inv;
            }
            else
            {
                w0 = 1f; w1 = w2 = w3 = 0f;
            }
            boneWeights[i] = new BoneWeight
            {
                boneIndex0 = bi0, boneIndex1 = bi1, boneIndex2 = bi2, boneIndex3 = bi3,
                weight0 = w0, weight1 = w1, weight2 = w2, weight3 = w3
            };
        }

        int faceIdxCount = baseMeta.hdFaceTris * 3;
        int bodyIdxCount = baseMeta.bodyTris * 3;
        var faceTris = new int[faceIdxCount];
        var bodyTris = new int[bodyIdxCount];
        for (int i = 0; i < baseMeta.hdFaceTris; i++)
        {
            int a = BitConverter.ToUInt16(baseRaw, off); off += 2;
            int b = BitConverter.ToUInt16(baseRaw, off); off += 2;
            int c = BitConverter.ToUInt16(baseRaw, off); off += 2;
            faceTris[i * 3] = a;
            faceTris[i * 3 + 1] = c; // flip winding for RH->LH
            faceTris[i * 3 + 2] = b;
        }
        for (int i = 0; i < baseMeta.bodyTris; i++)
        {
            int a = BitConverter.ToUInt16(baseRaw, off); off += 2;
            int b = BitConverter.ToUInt16(baseRaw, off); off += 2;
            int c = BitConverter.ToUInt16(baseRaw, off); off += 2;
            bodyTris[i * 3] = a;
            bodyTris[i * 3 + 1] = c;
            bodyTris[i * 3 + 2] = b;
        }

        // 2. Create Root & 22-Bone Hierarchy
        var rootGo = new GameObject("Cat_" + skinMeta.key);
        int boneCount = baseMeta.bones.Length;
        var bones = new Transform[boneCount];
        var bindposes = new Matrix4x4[boneCount];
        var worldPos = new Vector3[boneCount];

        for (int i = 0; i < boneCount; i++)
        {
            var bm = baseMeta.bones[i];
            var bGo = new GameObject(bm.name);
            var wp = new Vector3(-bm.px, bm.py, bm.pz);
            worldPos[i] = wp;
            if (bm.parent < 0)
            {
                bGo.transform.SetParent(rootGo.transform, false);
                bGo.transform.localPosition = wp;
            }
            else
            {
                bGo.transform.SetParent(bones[bm.parent], false);
                bGo.transform.localPosition = wp - worldPos[bm.parent];
            }
            bGo.transform.localRotation = Quaternion.identity;
            bGo.transform.localScale = Vector3.one;
            bones[i] = bGo.transform;
            bindposes[i] = Matrix4x4.Translate(-wp);
        }

        // 3. Assemble Body SkinnedMesh
        var bodyMesh = new Mesh();
        bodyMesh.name = "CatBodyMesh_" + skinMeta.key;
        bodyMesh.vertices = positions;
        bodyMesh.normals = normals;
        bodyMesh.colors = colors;
        bodyMesh.uv = uvs;
        bodyMesh.boneWeights = boneWeights;
        bodyMesh.bindposes = bindposes;
        bodyMesh.subMeshCount = 2;
        bodyMesh.SetTriangles(faceTris, 0);
        bodyMesh.SetTriangles(bodyTris, 1);

        if (baseMorph != null && baseMorph.Length > 0 && baseMeta.morphCount > 0)
        {
            int mo = 0;
            var deltaV = new Vector3[V];
            for (int m = 0; m < baseMeta.morphCount; m++)
            {
                for (int i = 0; i < V; i++)
                {
                    float dx = BitConverter.ToInt16(baseMorph, mo) / posScale; mo += 2;
                    float dy = BitConverter.ToInt16(baseMorph, mo) / posScale; mo += 2;
                    float dz = BitConverter.ToInt16(baseMorph, mo) / posScale; mo += 2;
                    deltaV[i] = new Vector3(-dx, dy, dz);
                }
                string mName = m < MorphNames.Length ? MorphNames[m] : ("morph_" + m);
                bodyMesh.AddBlendShapeFrame(mName, 100f, deltaV, null, null);
            }
        }
        bodyMesh.RecalculateBounds();
        ctx.AddObjectToAsset("body_mesh", bodyMesh);

        // Materials
        var matFace = new Material(shader);
        matFace.name = "CatFace_" + skinMeta.key;
        matFace.SetTexture("_MainTex", faceOpenTex);
        matFace.SetColor("_Color", Color.white);
        matFace.SetFloat("_UseVertexColor", 0f);
        matFace.SetFloat("_Glossiness", 0.28f); // 1 - 0.72 roughness
        matFace.SetFloat("_Metallic", 0.03f);
        matFace.SetFloat("_Cull", 2f); // Back
        matFace.SetFloat("_FlipBackNormal", 0f);
        ctx.AddObjectToAsset("mat_face", matFace);

        var matBody = new Material(shader);
        matBody.name = "CatBody_" + skinMeta.key;
        matBody.SetColor("_Color", Color.white);
        matBody.SetFloat("_UseVertexColor", 1f);
        matBody.SetFloat("_Glossiness", 0.10f); // 1 - 0.90 roughness
        matBody.SetFloat("_Metallic", 0.02f);
        matBody.SetFloat("_Cull", 2f);
        matBody.SetFloat("_FlipBackNormal", 0f);
        ctx.AddObjectToAsset("mat_body", matBody);

        var bodyGo = new GameObject("BodyMesh");
        bodyGo.transform.SetParent(rootGo.transform, false);
        var bodySmr = bodyGo.AddComponent<SkinnedMeshRenderer>();
        bodySmr.sharedMesh = bodyMesh;
        bodySmr.bones = bones;
        bodySmr.rootBone = bones[0];
        bodySmr.sharedMaterials = new[] { matFace, matBody };
        bodySmr.shadowCastingMode = ShadowCastingMode.On;
        bodySmr.receiveShadows = true;
        bodySmr.updateWhenOffscreen = true;

        // 4. Decode & Assemble 12,000 Solid Velvet Fur Blades (Plan B, exact match to rigged_cat_controller.js)
        if (furRaw != null && furRaw.Length > 0 && baseMeta.furCount > 0)
        {
            int NF = baseMeta.furCount;
            float fScale = baseMeta.furScale;
            int fo = 0;

            var rPos = new float[NF * 3];
            for (int i = 0; i < NF * 3; i++) { rPos[i] = BitConverter.ToInt16(furRaw, fo) / fScale; fo += 2; }
            var tPos = new float[NF * 3];
            for (int i = 0; i < NF * 3; i++) { tPos[i] = BitConverter.ToInt16(furRaw, fo) / fScale; fo += 2; }
            var fNrm = new float[NF * 3];
            for (int i = 0; i < NF * 3; i++) { fNrm[i] = (sbyte)furRaw[fo++] / 127f; }

            bool hasSkinRoot = skinFurRoot != null && skinFurRoot.Length == NF * 3;
            bool hasSkinTip = skinFurTip != null && skinFurTip.Length == NF * 3;
            var cRoot = new Color[NF];
            for (int i = 0; i < NF; i++)
            {
                byte r0 = furRaw[fo++], g0 = furRaw[fo++], b0 = furRaw[fo++];
                float rr = Mathf.Pow((hasSkinRoot ? skinFurRoot[i * 3] : r0) / 255f, 2.2f) * 0.88f;
                float gg = Mathf.Pow((hasSkinRoot ? skinFurRoot[i * 3 + 1] : g0) / 255f, 2.2f) * 0.88f;
                float bb = Mathf.Pow((hasSkinRoot ? skinFurRoot[i * 3 + 2] : b0) / 255f, 2.2f) * 0.88f;
                cRoot[i] = new Color(rr, gg, bb, 1f);
            }
            var cTip = new Color[NF];
            for (int i = 0; i < NF; i++)
            {
                byte r0 = furRaw[fo++], g0 = furRaw[fo++], b0 = furRaw[fo++];
                float rr = Mathf.Pow((hasSkinTip ? skinFurTip[i * 3] : r0) / 255f, 2.2f) * 1.04f;
                float gg = Mathf.Pow((hasSkinTip ? skinFurTip[i * 3 + 1] : g0) / 255f, 2.2f) * 1.04f;
                float bb = Mathf.Pow((hasSkinTip ? skinFurTip[i * 3 + 2] : b0) / 255f, 2.2f) * 1.04f;
                cTip[i] = new Color(rr, gg, bb, 1f);
            }

            int fBidxOff = fo; fo += NF * 4;
            int fBwOff = fo; fo += NF * 4;

            int FV = NF * 3;
            var bladePos = new Vector3[FV];
            var bladeNrm = new Vector3[FV];
            var bladeCol = new Color[FV];
            var bladeWgt = new BoneWeight[FV];
            var bladeTris = new int[FV];

            const float HALF_W = 0.0020f;
            for (int i = 0; i < NF; i++)
            {
                int i3 = i * 3;
                float rx = rPos[i3], ry = rPos[i3 + 1], rz = rPos[i3 + 2];
                float nx = fNrm[i3], ny = fNrm[i3 + 1], nz = fNrm[i3 + 2];

                // Exact Y-aware head-only exclusion + paw feathering from rigged_cat_controller.js
                float fHead = 1.0f;
                if (rz > 0.18f && ry > 0.245f)
                {
                    float hy = Mathf.Clamp01((0.310f - ry) / 0.065f);
                    float hz = Mathf.Clamp01((0.255f - rz) / 0.075f);
                    fHead = Mathf.Max(hy, hz);
                }
                float fLeg = Mathf.Clamp01((ry - 0.088f) / 0.068f);
                float feather = fHead * fHead * (3f - 2f * fHead) * fLeg * fLeg * (3f - 2f * fLeg);

                float dx = (tPos[i3] - rx) * feather;
                float dy = (tPos[i3 + 1] - ry) * feather;
                float dz = (tPos[i3 + 2] - rz) * feather;
                float tx = rx + dx, ty = ry + dy, tz = rz + dz;

                float hw = HALF_W * (0.45f + 0.55f * feather);
                float sx = dy * nz - dz * ny;
                float sy = dz * nx - dx * nz;
                float sz = dx * ny - dy * nx;
                float sl = Mathf.Sqrt(sx * sx + sy * sy + sz * sz);
                if (sl > 1e-5f) { sx = (sx / sl) * hw; sy = (sy / sl) * hw; sz = (sz / sl) * hw; }
                else { sx = hw; sy = 0f; sz = 0f; }

                // Convert RH -> LH (-x, y, z)
                bladePos[i3]     = new Vector3(-(rx - sx), ry - sy, rz - sz);
                bladePos[i3 + 1] = new Vector3(-(rx + sx), ry + sy, rz + sz);
                bladePos[i3 + 2] = new Vector3(-tx, ty, tz);

                Vector3 nUnity = new Vector3(-nx, ny, nz);
                if (nUnity.sqrMagnitude > 1e-6f) nUnity.Normalize();
                else nUnity = Vector3.up;

                int i4 = i * 4;
                float w0 = furRaw[fBwOff + i4] / 255f;
                float w1 = furRaw[fBwOff + i4 + 1] / 255f;
                float w2 = furRaw[fBwOff + i4 + 2] / 255f;
                float w3 = furRaw[fBwOff + i4 + 3] / 255f;
                float sum = w0 + w1 + w2 + w3;
                if (sum > 1e-5f) { float inv = 1f / sum; w0 *= inv; w1 *= inv; w2 *= inv; w3 *= inv; }
                else { w0 = 1f; w1 = w2 = w3 = 0f; }

                var bw = new BoneWeight
                {
                    boneIndex0 = furRaw[fBidxOff + i4],
                    boneIndex1 = furRaw[fBidxOff + i4 + 1],
                    boneIndex2 = furRaw[fBidxOff + i4 + 2],
                    boneIndex3 = furRaw[fBidxOff + i4 + 3],
                    weight0 = w0, weight1 = w1, weight2 = w2, weight3 = w3
                };

                bladeNrm[i3] = nUnity; bladeNrm[i3 + 1] = nUnity; bladeNrm[i3 + 2] = nUnity;
                bladeCol[i3] = cRoot[i]; bladeCol[i3 + 1] = cRoot[i]; bladeCol[i3 + 2] = cTip[i];
                bladeWgt[i3] = bw; bladeWgt[i3 + 1] = bw; bladeWgt[i3 + 2] = bw;

                // Flip winding (0, 2, 1)
                bladeTris[i3] = i3;
                bladeTris[i3 + 1] = i3 + 2;
                bladeTris[i3 + 2] = i3 + 1;
            }

            var furMesh = new Mesh();
            furMesh.name = "CatFurMesh_" + skinMeta.key;
            furMesh.vertices = bladePos;
            furMesh.normals = bladeNrm;
            furMesh.colors = bladeCol;
            furMesh.boneWeights = bladeWgt;
            furMesh.bindposes = bindposes;
            furMesh.triangles = bladeTris;

            if (furMorph != null && furMorph.Length > 0 && baseMeta.furMorphCount > 0)
            {
                int fmo = 0;
                var deltaF = new Vector3[FV];
                for (int m = 0; m < baseMeta.furMorphCount; m++)
                {
                    for (int i = 0; i < NF; i++)
                    {
                        float dx = BitConverter.ToInt16(furMorph, fmo) / fScale; fmo += 2;
                        float dy = BitConverter.ToInt16(furMorph, fmo) / fScale; fmo += 2;
                        float dz = BitConverter.ToInt16(furMorph, fmo) / fScale; fmo += 2;
                        var dv = new Vector3(-dx, dy, dz);
                        int i3 = i * 3;
                        deltaF[i3] = dv; deltaF[i3 + 1] = dv; deltaF[i3 + 2] = dv;
                    }
                    string mName = m < MorphNames.Length ? MorphNames[m] : ("morph_" + m);
                    furMesh.AddBlendShapeFrame(mName, 100f, deltaF, null, null);
                }
            }
            furMesh.RecalculateBounds();
            ctx.AddObjectToAsset("fur_mesh", furMesh);

            var matFur = new Material(shader);
            matFur.name = "CatFur_" + skinMeta.key;
            matFur.SetColor("_Color", Color.white);
            matFur.SetFloat("_UseVertexColor", 1f);
            matFur.SetFloat("_Glossiness", 0.08f); // 1 - 0.92 roughness
            matFur.SetFloat("_Metallic", 0f);
            matFur.SetFloat("_Cull", 0f); // DoubleSide
            matFur.SetFloat("_FlipBackNormal", 0f); // Keep outward body normal on both sides
            ctx.AddObjectToAsset("mat_fur", matFur);

            var furGo = new GameObject("FurMesh");
            furGo.transform.SetParent(rootGo.transform, false);
            var furSmr = furGo.AddComponent<SkinnedMeshRenderer>();
            furSmr.sharedMesh = furMesh;
            furSmr.bones = bones;
            furSmr.rootBone = bones[0];
            furSmr.sharedMaterial = matFur;
            furSmr.shadowCastingMode = ShadowCastingMode.Off;
            furSmr.receiveShadows = true;
            furSmr.updateWhenOffscreen = true;
        }

        // Collider for raycast tapping/petting
        var box = rootGo.AddComponent<BoxCollider>();
        box.center = new Vector3(0f, 0.27f, 0.04f);
        box.size = new Vector3(0.32f, 0.56f, 0.84f);

        ctx.AddObjectToAsset("root", rootGo);
        ctx.SetMainObject(rootGo);
    }
}
