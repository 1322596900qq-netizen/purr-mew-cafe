using System;
using System.IO;
using System.IO.Compression;
using System.Text;
using UnityEditor;
using UnityEditor.AssetImporters;
using UnityEngine;
using UnityEngine.Rendering;

// Native Unity ScriptedImporter for exact Web-exported cat outfits (.pmoutfit).
// Imports all 31 costumes with their exact skinned garment shells (22 bones + 4 pose blendshapes),
// CanvasTexture fabrics, and sculpted bone-mounted accessories with animated pivots.
[ScriptedImporter(3, "pmoutfit")]
public class PurrMewOutfitImporter : ScriptedImporter
{
    const string OpaqueShaderPath = "Assets/PurrMew/Shaders/PurrMewPBRVertexColor.shader";
    const string CatBaseAssetPath = "Assets/PurrMew/Cats/cat_base.bytes";
    static readonly string[] MorphNames = { "sleep", "groom", "scratch", "eat" };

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
    class CatBaseMeta
    {
        public BoneMeta[] bones;
    }

    [Serializable]
    class TexMeta
    {
        public int width;
        public int height;
        public int wrapS;
        public int wrapT;
        public float repeatX;
        public float repeatY;
        public float offsetX;
        public float offsetY;
        public bool flipY;
        public int pngOffset;
        public int pngLength;
    }

    [Serializable]
    class MatMeta
    {
        public float[] color;
        public float[] emissive;
        public float roughness;
        public float metalness;
        public bool doubleSide;
        public float alphaTest;
        public bool transparent;
        public int texIndex;
    }

    [Serializable]
    class ShellMeta
    {
        public string name;
        public int matIndex;
        public int vertCount;
        public int triCount;
        public bool idx32;
        public float posScale;
        public float morphScale;
        public int morphCount;
        public int posOffset;
        public int nrmOffset;
        public int uvOffset;
        public int sidxOffset;
        public int swgtOffset;
        public int idxOffset;
        public int morphOffset;
    }

    [Serializable]
    class PropMeshMeta
    {
        public int matIndex;
        public int vertCount;
        public int triCount;
        public bool idx32;
        public bool hasUv;
        public int posOffset;
        public int nrmOffset;
        public int uvOffset;
        public int idxOffset;
    }

    [Serializable]
    class NodeMeta
    {
        public int parentIndex;
        public string name;
        public float px, py, pz;
        public float qx, qy, qz, qw;
        public float sx, sy, sz;
        public int meshIndex;
        public bool hasAnim;
        public string animKind;
        public float animSide;
        public string animAxis;
        public float animBase;
        public float animPhase;
        public float animEx, animEy, animEz;
    }

    [Serializable]
    class PropMountMeta
    {
        public string boneName;
        public NodeMeta[] nodes;
    }

    [Serializable]
    class OutfitHeader
    {
        public string id;
        public TexMeta[] textures;
        public MatMeta[] materials;
        public ShellMeta[] shells;
        public PropMeshMeta[] propMeshes;
        public PropMountMeta[] props;
    }

    static Matrix4x4[] LoadCatBindposes()
    {
        if (!File.Exists(CatBaseAssetPath)) return null;
        using (var fs = File.OpenRead(CatBaseAssetPath))
        using (var br = new BinaryReader(fs))
        {
            string magic = Encoding.ASCII.GetString(br.ReadBytes(4));
            if (magic != "PMCB") return null;
            int metaLen = br.ReadInt32();
            string json = Encoding.UTF8.GetString(br.ReadBytes(metaLen));
            var bm = JsonUtility.FromJson<CatBaseMeta>(json);
            if (bm == null || bm.bones == null || bm.bones.Length == 0) return null;
            var bp = new Matrix4x4[bm.bones.Length];
            for (int i = 0; i < bm.bones.Length; i++)
            {
                var b = bm.bones[i];
                var wp = new Vector3(-b.px, b.py, b.pz);
                bp[i] = Matrix4x4.Translate(-wp);
            }
            return bp;
        }
    }

    static byte[] DecompressIfGzip(byte[] raw)
    {
        if (raw.Length >= 2 && raw[0] == 0x1F && raw[1] == 0x8B)
        {
            using (var msIn = new MemoryStream(raw))
            using (var gz = new GZipStream(msIn, CompressionMode.Decompress))
            using (var msOut = new MemoryStream())
            {
                gz.CopyTo(msOut);
                return msOut.ToArray();
            }
        }
        return raw;
    }

    static TextureWrapMode ThreeWrapToUnity(int wrap)
    {
        if (wrap == 1000) return TextureWrapMode.Repeat;
        if (wrap == 1002) return TextureWrapMode.Mirror;
        return TextureWrapMode.Clamp;
    }

    public override void OnImportAsset(AssetImportContext ctx)
    {
        ctx.DependsOnSourceAsset(OpaqueShaderPath);
        ctx.DependsOnSourceAsset(CatBaseAssetPath);

        byte[] fileBytes = File.ReadAllBytes(ctx.assetPath);
        byte[] payload = DecompressIfGzip(fileBytes);
        if (payload.Length < 12 || Encoding.ASCII.GetString(payload, 0, 4) != "PMOF")
        {
            ctx.LogImportError("Invalid PMOF outfit header: " + ctx.assetPath);
            return;
        }

        int hdrLen = BitConverter.ToInt32(payload, 4);
        string hdrJson = Encoding.UTF8.GetString(payload, 8, hdrLen);
        var hdr = JsonUtility.FromJson<OutfitHeader>(hdrJson);
        int binLen = BitConverter.ToInt32(payload, 8 + hdrLen);
        int binBase = 12 + hdrLen;
        if (hdr == null || binBase + binLen > payload.Length)
        {
            ctx.LogImportError("Corrupt PMOF payload: " + ctx.assetPath);
            return;
        }

        Shader shader = AssetDatabase.LoadAssetAtPath<Shader>(OpaqueShaderPath);
        if (shader == null) shader = Shader.Find("PurrMew/PBRVertexColor");
        if (shader == null) shader = Shader.Find("Diffuse");

        Matrix4x4[] bindposes = LoadCatBindposes();
        if (bindposes == null)
        {
            ctx.LogImportError("Missing cat_base.bytes bindposes while importing outfit: " + ctx.assetPath);
            return;
        }

        // 1. Textures
        int texCount = hdr.textures != null ? hdr.textures.Length : 0;
        var textures = new Texture2D[texCount];
        for (int i = 0; i < texCount; i++)
        {
            var tm = hdr.textures[i];
            var png = new byte[tm.pngLength];
            Buffer.BlockCopy(payload, binBase + tm.pngOffset, png, 0, tm.pngLength);
            var tex = new Texture2D(2, 2, TextureFormat.RGBA32, true, false);
            tex.name = "OutfitTex_" + hdr.id + "_" + i;
            tex.LoadImage(png, false);
            tex.wrapModeU = ThreeWrapToUnity(tm.wrapS);
            tex.wrapModeV = ThreeWrapToUnity(tm.wrapT);
            tex.filterMode = FilterMode.Bilinear;
            tex.anisoLevel = 4;
            tex.Apply(true, true);
            textures[i] = tex;
            ctx.AddObjectToAsset("tex_" + i, tex);
        }

        // 2. Materials
        int matCount = hdr.materials != null ? hdr.materials.Length : 0;
        var materials = new Material[matCount];
        for (int i = 0; i < matCount; i++)
        {
            var mm = hdr.materials[i];
            var mat = new Material(shader);
            mat.name = "OutfitMat_" + hdr.id + "_" + i;
            Color col = (mm.color != null && mm.color.Length >= 4)
                ? new Color(mm.color[0], mm.color[1], mm.color[2], mm.color[3])
                : Color.white;
            mat.SetColor("_Color", col);

            if (mm.emissive != null && mm.emissive.Length >= 3 &&
                (mm.emissive[0] > 0.0005f || mm.emissive[1] > 0.0005f || mm.emissive[2] > 0.0005f))
            {
                mat.SetColor("_EmissionColor", new Color(mm.emissive[0], mm.emissive[1], mm.emissive[2], 1f));
            }
            else
            {
                mat.SetColor("_EmissionColor", Color.black);
            }

            mat.SetFloat("_UseVertexColor", 0f);
            mat.SetFloat("_Glossiness", Mathf.Clamp01(1f - mm.roughness));
            mat.SetFloat("_Metallic", Mathf.Clamp01(mm.metalness));
            mat.SetFloat("_Cull", mm.doubleSide ? 0f : 2f);
            mat.SetFloat("_FlipBackNormal", mm.doubleSide ? 1f : 0f);

            float cutoff = mm.alphaTest > 0.001f ? mm.alphaTest : (mm.transparent ? 0.12f : 0f);
            mat.SetFloat("_AlphaCutoff", cutoff);

            if (mm.texIndex >= 0 && mm.texIndex < texCount && textures[mm.texIndex] != null)
            {
                var tm = hdr.textures[mm.texIndex];
                mat.SetTexture("_MainTex", textures[mm.texIndex]);
                mat.SetTextureScale("_MainTex", new Vector2(tm.repeatX != 0f ? tm.repeatX : 1f, tm.repeatY != 0f ? tm.repeatY : 1f));
                mat.SetTextureOffset("_MainTex", new Vector2(tm.offsetX, tm.offsetY));
            }

            materials[i] = mat;
            ctx.AddObjectToAsset("mat_" + i, mat);
        }

        var rootGo = new GameObject("Outfit_" + hdr.id);

        // 3. Skinned Garment Shells
        int shellCount = hdr.shells != null ? hdr.shells.Length : 0;
        for (int si = 0; si < shellCount; si++)
        {
            var sm = hdr.shells[si];
            int V = sm.vertCount;
            int T = sm.triCount;
            if (V <= 0 || T <= 0) continue;

            var verts = new Vector3[V];
            int po = binBase + sm.posOffset;
            float invPos = 1f / (sm.posScale > 0f ? sm.posScale : 16000f);
            for (int i = 0; i < V; i++)
            {
                float x = BitConverter.ToInt16(payload, po) * invPos; po += 2;
                float y = BitConverter.ToInt16(payload, po) * invPos; po += 2;
                float z = BitConverter.ToInt16(payload, po) * invPos; po += 2;
                verts[i] = new Vector3(-x, y, z);
            }

            var norms = new Vector3[V];
            int no = binBase + sm.nrmOffset;
            for (int i = 0; i < V; i++)
            {
                float nx = (sbyte)payload[no++] / 127f;
                float ny = (sbyte)payload[no++] / 127f;
                float nz = (sbyte)payload[no++] / 127f;
                var n = new Vector3(-nx, ny, nz);
                norms[i] = n.sqrMagnitude > 1e-6f ? n.normalized : Vector3.up;
            }

            bool flipV = false;
            if (sm.matIndex >= 0 && sm.matIndex < matCount)
            {
                int ti = hdr.materials[sm.matIndex].texIndex;
                if (ti >= 0 && ti < texCount && !hdr.textures[ti].flipY) flipV = true;
            }
            var uvs = new Vector2[V];
            int uo = binBase + sm.uvOffset;
            for (int i = 0; i < V; i++)
            {
                float u = BitConverter.ToSingle(payload, uo); uo += 4;
                float v = BitConverter.ToSingle(payload, uo); uo += 4;
                uvs[i] = new Vector2(u, flipV ? (1f - v) : v);
            }

            var weights = new BoneWeight[V];
            int sio = binBase + sm.sidxOffset;
            int swo = binBase + sm.swgtOffset;
            for (int i = 0; i < V; i++)
            {
                int b0 = payload[sio++], b1 = payload[sio++], b2 = payload[sio++], b3 = payload[sio++];
                float w0 = payload[swo++] / 255f;
                float w1 = payload[swo++] / 255f;
                float w2 = payload[swo++] / 255f;
                float w3 = payload[swo++] / 255f;
                float sum = w0 + w1 + w2 + w3;
                if (sum > 1e-5f) { float inv = 1f / sum; w0 *= inv; w1 *= inv; w2 *= inv; w3 *= inv; }
                else { w0 = 1f; w1 = w2 = w3 = 0f; }
                weights[i] = new BoneWeight
                {
                    boneIndex0 = b0, boneIndex1 = b1, boneIndex2 = b2, boneIndex3 = b3,
                    weight0 = w0, weight1 = w1, weight2 = w2, weight3 = w3
                };
            }

            var tris = new int[T * 3];
            int io = binBase + sm.idxOffset;
            for (int i = 0; i < T; i++)
            {
                int a, b, c;
                if (sm.idx32)
                {
                    a = BitConverter.ToInt32(payload, io); io += 4;
                    b = BitConverter.ToInt32(payload, io); io += 4;
                    c = BitConverter.ToInt32(payload, io); io += 4;
                }
                else
                {
                    a = BitConverter.ToUInt16(payload, io); io += 2;
                    b = BitConverter.ToUInt16(payload, io); io += 2;
                    c = BitConverter.ToUInt16(payload, io); io += 2;
                }
                tris[i * 3] = a;
                tris[i * 3 + 1] = c; // flip winding for RH -> LH
                tris[i * 3 + 2] = b;
            }

            var mesh = new Mesh();
            mesh.name = "Shell_" + hdr.id + "_" + si;
            if (V > 65535) mesh.indexFormat = IndexFormat.UInt32;
            mesh.vertices = verts;
            mesh.normals = norms;
            mesh.uv = uvs;
            mesh.boneWeights = weights;
            mesh.bindposes = bindposes;
            mesh.triangles = tris;

            if (sm.morphCount > 0 && sm.morphOffset >= 0)
            {
                int mo = binBase + sm.morphOffset;
                float invM = 1f / (sm.morphScale > 0f ? sm.morphScale : 16000f);
                var deltaV = new Vector3[V];
                for (int m = 0; m < sm.morphCount; m++)
                {
                    for (int i = 0; i < V; i++)
                    {
                        float dx = BitConverter.ToInt16(payload, mo) * invM; mo += 2;
                        float dy = BitConverter.ToInt16(payload, mo) * invM; mo += 2;
                        float dz = BitConverter.ToInt16(payload, mo) * invM; mo += 2;
                        deltaV[i] = new Vector3(-dx, dy, dz);
                    }
                    string mName = m < MorphNames.Length ? MorphNames[m] : ("morph_" + m);
                    mesh.AddBlendShapeFrame(mName, 100f, deltaV, null, null);
                }
            }
            mesh.RecalculateBounds();
            ctx.AddObjectToAsset("shell_mesh_" + si, mesh);

            var shellGo = new GameObject((string.IsNullOrEmpty(sm.name) ? ("Shell_" + si) : sm.name)
                + "#SHELL:" + sm.matIndex);
            shellGo.transform.SetParent(rootGo.transform, false);
            // 注意：不能用自定义 MonoBehaviour 做标记——本工程的脚本 GUID 与工程内序列化不一致，
            // 存进资产的组件会变成 Missing Script。改用内置 MeshFilter/MeshRenderer + 名字里的指令。
            var shellMf = shellGo.AddComponent<MeshFilter>();
            shellMf.sharedMesh = mesh;
            var shellMr = shellGo.AddComponent<MeshRenderer>();
            if (sm.matIndex >= 0 && sm.matIndex < matCount) shellMr.sharedMaterial = materials[sm.matIndex];
            shellMr.shadowCastingMode = ShadowCastingMode.On;
            shellMr.receiveShadows = true;
        }

        // 4. Static Prop Meshes
        int pmCount = hdr.propMeshes != null ? hdr.propMeshes.Length : 0;
        var propUnityMeshes = new Mesh[pmCount];
        for (int pi = 0; pi < pmCount; pi++)
        {
            var pm = hdr.propMeshes[pi];
            int V = pm.vertCount;
            int T = pm.triCount;
            if (V <= 0 || T <= 0) continue;

            var verts = new Vector3[V];
            int po = binBase + pm.posOffset;
            for (int i = 0; i < V; i++)
            {
                float x = BitConverter.ToSingle(payload, po); po += 4;
                float y = BitConverter.ToSingle(payload, po); po += 4;
                float z = BitConverter.ToSingle(payload, po); po += 4;
                verts[i] = new Vector3(-x, y, z);
            }

            var norms = new Vector3[V];
            int no = binBase + pm.nrmOffset;
            for (int i = 0; i < V; i++)
            {
                float nx = (sbyte)payload[no++] / 127f;
                float ny = (sbyte)payload[no++] / 127f;
                float nz = (sbyte)payload[no++] / 127f;
                var n = new Vector3(-nx, ny, nz);
                norms[i] = n.sqrMagnitude > 1e-6f ? n.normalized : Vector3.up;
            }

            Vector2[] uvs = null;
            if (pm.hasUv && pm.uvOffset >= 0)
            {
                bool flipV = false;
                if (pm.matIndex >= 0 && pm.matIndex < matCount)
                {
                    int ti = hdr.materials[pm.matIndex].texIndex;
                    if (ti >= 0 && ti < texCount && !hdr.textures[ti].flipY) flipV = true;
                }
                uvs = new Vector2[V];
                int uo = binBase + pm.uvOffset;
                for (int i = 0; i < V; i++)
                {
                    float u = BitConverter.ToSingle(payload, uo); uo += 4;
                    float v = BitConverter.ToSingle(payload, uo); uo += 4;
                    uvs[i] = new Vector2(u, flipV ? (1f - v) : v);
                }
            }

            var tris = new int[T * 3];
            int io = binBase + pm.idxOffset;
            for (int i = 0; i < T; i++)
            {
                int a, b, c;
                if (pm.idx32)
                {
                    a = BitConverter.ToInt32(payload, io); io += 4;
                    b = BitConverter.ToInt32(payload, io); io += 4;
                    c = BitConverter.ToInt32(payload, io); io += 4;
                }
                else
                {
                    a = BitConverter.ToUInt16(payload, io); io += 2;
                    b = BitConverter.ToUInt16(payload, io); io += 2;
                    c = BitConverter.ToUInt16(payload, io); io += 2;
                }
                tris[i * 3] = a;
                tris[i * 3 + 1] = c;
                tris[i * 3 + 2] = b;
            }

            var mesh = new Mesh();
            mesh.name = "Prop_" + hdr.id + "_" + pi;
            if (V > 65535) mesh.indexFormat = IndexFormat.UInt32;
            mesh.vertices = verts;
            mesh.normals = norms;
            if (uvs != null) mesh.uv = uvs;
            mesh.triangles = tris;
            mesh.RecalculateBounds();
            propUnityMeshes[pi] = mesh;
            ctx.AddObjectToAsset("prop_mesh_" + pi, mesh);
        }

        // 5. Bone-Mounted Prop Hierarchies
        int propMountCount = hdr.props != null ? hdr.props.Length : 0;
        for (int mi = 0; mi < propMountCount; mi++)
        {
            var mount = hdr.props[mi];
            if (mount == null || mount.nodes == null || mount.nodes.Length == 0) continue;
            var nodeGos = new GameObject[mount.nodes.Length];
            for (int ni = 0; ni < mount.nodes.Length; ni++)
            {
                var nm = mount.nodes[ni];
                string nodeName = string.IsNullOrEmpty(nm.name) ? ("Part_" + ni) : nm.name;
                if (ni == 0) nodeName += "#MOUNT:" + mount.boneName;
                if (nm.hasAnim)
                {
                    nodeName += "#ANIM:" + nm.animKind + "," + nm.animSide.ToString("R") + "," + nm.animAxis + ","
                        + nm.animBase.ToString("R") + "," + nm.animPhase.ToString("R") + ","
                        + nm.animEx.ToString("R") + "," + nm.animEy.ToString("R") + "," + nm.animEz.ToString("R");
                }
                var go = new GameObject(nodeName);
                nodeGos[ni] = go;
                Transform parentTr = (nm.parentIndex >= 0 && nm.parentIndex < ni)
                    ? nodeGos[nm.parentIndex].transform
                    : rootGo.transform;
                go.transform.SetParent(parentTr, false);
                go.transform.localPosition = new Vector3(-nm.px, nm.py, nm.pz);
                var q = new Quaternion(nm.qx, -nm.qy, -nm.qz, nm.qw);
                go.transform.localRotation = (q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w > 1e-6f) ? q.normalized : Quaternion.identity;
                go.transform.localScale = new Vector3(nm.sx, nm.sy, nm.sz);

                if (nm.meshIndex >= 0 && nm.meshIndex < pmCount && propUnityMeshes[nm.meshIndex] != null)
                {
                    var mf = go.AddComponent<MeshFilter>();
                    mf.sharedMesh = propUnityMeshes[nm.meshIndex];
                    var mr = go.AddComponent<MeshRenderer>();
                    int mIdx = hdr.propMeshes[nm.meshIndex].matIndex;
                    if (mIdx >= 0 && mIdx < matCount) mr.sharedMaterial = materials[mIdx];
                    mr.shadowCastingMode = ShadowCastingMode.On;
                    mr.receiveShadows = true;
                }
            }
        }

        ctx.AddObjectToAsset("root", rootGo);
        ctx.SetMainObject(rootGo);
    }
}
