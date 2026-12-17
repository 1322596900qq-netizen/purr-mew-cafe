using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;
using UnityEditor;
using UnityEditor.AssetImporters;
using UnityEngine;
using UnityEngine.Rendering;

// Native Unity ScriptedImporter for Purr Mew Cafe GLB assets (Sakura Courtyard, 63 GLBs).
// Preserves full high-poly geometry, linear COLOR_0 vertex colors, PBR roughness/metallic,
// emissive strength (lanterns), and translucent glass/water materials.
[ScriptedImporter(1, "glb")]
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

        byte[] bytes = File.ReadAllBytes(ctx.assetPath);
        if (bytes.Length < 20)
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
        var materialsJson = GetList(root, "materials");
        var meshesJson = GetList(root, "meshes");

        string assetName = Path.GetFileNameWithoutExtension(ctx.assetPath);
        var rootGo = new GameObject(assetName);

        // Pre-create materials per glTF material index
        var matList = new List<Material>();
        if (materialsJson != null)
        {
            for (int mi = 0; mi < materialsJson.Count; mi++)
            {
                var mDict = materialsJson[mi] as Dictionary<string, object>;
                matList.Add(BuildMaterial(mDict, mi, assetName, opaqueShader, glassShader, ctx));
            }
        }

        if (meshesJson != null && meshesJson.Count > 0)
        {
            for (int meshIdx = 0; meshIdx < meshesJson.Count; meshIdx++)
            {
                var meshDict = meshesJson[meshIdx] as Dictionary<string, object>;
                var primitives = GetList(meshDict, "primitives");
                if (primitives == null || primitives.Count == 0) continue;

                GameObject targetGo = (meshesJson.Count == 1)
                    ? rootGo
                    : new GameObject(GetString(meshDict, "name", assetName + "_mesh_" + meshIdx));
                if (targetGo != rootGo) targetGo.transform.SetParent(rootGo.transform, false);

                var allPos = new List<Vector3>();
                var allNrm = new List<Vector3>();
                var allCol = new List<Color>();
                var submeshIndices = new List<int[]>();
                var submeshMats = new List<Material>();
                bool anyColor0 = false;
                bool anyNormal = false;

                // First pass: check whether any primitive has COLOR_0 or NORMAL
                for (int pi = 0; pi < primitives.Count; pi++)
                {
                    var pDict = primitives[pi] as Dictionary<string, object>;
                    var attrs = GetDict(pDict, "attributes");
                    if (attrs != null)
                    {
                        if (attrs.ContainsKey("COLOR_0")) anyColor0 = true;
                        if (attrs.ContainsKey("NORMAL")) anyNormal = true;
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

                    bool primHasColor = attrs.ContainsKey("COLOR_0");
                    if (anyColor0)
                    {
                        if (primHasColor)
                        {
                            int colAccIdx = GetInt(attrs, "COLOR_0", -1);
                            Color[] cols = ReadColor(accessors, bufferViews, binChunk, binOffset, colAccIdx);
                            allCol.AddRange(cols);
                        }
                        else
                        {
                            for (int i = 0; i < vCount; i++) allCol.Add(Color.white);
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
                        mat.name = assetName + "_default_" + pi;
                        mat.SetFloat("_UseVertexColor", anyColor0 ? 1f : 0f);
                        ctx.AddObjectToAsset("mat_def_" + pi, mat);
                    }
                    if (anyColor0 && mat.HasProperty("_UseVertexColor"))
                    {
                        mat.SetFloat("_UseVertexColor", 1f);
                    }
                    submeshMats.Add(mat);
                }

                var mesh = new Mesh();
                mesh.name = assetName + (meshesJson.Count > 1 ? ("_" + meshIdx) : "");
                if (allPos.Count > 65535) mesh.indexFormat = IndexFormat.UInt32;
                mesh.SetVertices(allPos);
                if (anyNormal && allNrm.Count == allPos.Count) mesh.SetNormals(allNrm);
                if (anyColor0 && allCol.Count == allPos.Count) mesh.SetColors(allCol);

                mesh.subMeshCount = submeshIndices.Count;
                for (int si = 0; si < submeshIndices.Count; si++)
                {
                    mesh.SetTriangles(submeshIndices[si], si);
                }
                if (!anyNormal) mesh.RecalculateNormals();
                mesh.RecalculateBounds();

                ctx.AddObjectToAsset("mesh_" + meshIdx, mesh);

                var mf = targetGo.AddComponent<MeshFilter>();
                mf.sharedMesh = mesh;
                var mr = targetGo.AddComponent<MeshRenderer>();
                mr.sharedMaterials = submeshMats.ToArray();
                mr.shadowCastingMode = ShadowCastingMode.On;
                mr.receiveShadows = true;
            }
        }

        ctx.AddObjectToAsset("root", rootGo);
        ctx.SetMainObject(rootGo);
    }

    static Material BuildMaterial(
        Dictionary<string, object> mDict, int index, string assetName,
        Shader opaqueShader, Shader glassShader, AssetImportContext ctx)
    {
        string matName = GetString(mDict, "name", assetName + "_mat_" + index);
        float br = 1f, bg = 1f, bb = 1f, ba = 1f;
        float metallic = 0f;
        float roughness = 0.85f;
        float transmission = 0f;
        float emissiveStrength = 1f;
        float er = 0f, eg = 0f, eb = 0f;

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

        Material mat;
        if (transmission > 0.05f)
        {
            mat = new Material(glassShader);
            mat.name = matName;
            // glTF baseColorFactor is linear; Unity Color property converts sRGB->linear in Linear space
            Color srgb = new Color(br, bg, bb, 1f).gamma;
            srgb.a = Mathf.Clamp(1.0f - transmission * 0.72f, 0.24f, 0.72f);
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
            mat.SetFloat("_Metallic", metallic);
            mat.SetFloat("_Glossiness", Mathf.Clamp01(1.0f - roughness));
            mat.SetFloat("_UseVertexColor", 0f); // Enabled automatically if mesh has COLOR_0
            mat.SetFloat("_FlipBackNormal", 1f);
            mat.SetFloat("_Cull", 0f); // DoubleSide matches sakura_room.js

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
            if (compType == 5126) // float32 (already linear in glTF)
            {
                r = BitConverter.ToSingle(bin, o);
                g = BitConverter.ToSingle(bin, o + 4);
                b = BitConverter.ToSingle(bin, o + 8);
                if (comps == 4) a = BitConverter.ToSingle(bin, o + 12);
            }
            else if (compType == 5123) // uint16 normalized (already linear in glTF)
            {
                r = BitConverter.ToUInt16(bin, o) / 65535f;
                g = BitConverter.ToUInt16(bin, o + 2) / 65535f;
                b = BitConverter.ToUInt16(bin, o + 4) / 65535f;
                if (comps == 4) a = BitConverter.ToUInt16(bin, o + 6) / 65535f;
            }
            else if (compType == 5121) // uint8 normalized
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
        if (compType == 5123) // uint16
        {
            for (int i = 0; i < count; i++) res[i] = baseVert + BitConverter.ToUInt16(bin, off + i * 2);
        }
        else if (compType == 5125) // uint32
        {
            for (int i = 0; i < count; i++) res[i] = baseVert + (int)BitConverter.ToUInt32(bin, off + i * 4);
        }
        else // uint8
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

    // Compact recursive-descent JSON parser for glTF JSON chunks
    static class MiniJson
    {
        public static object Parse(string s)
        {
            int idx = 0;
            return ParseValue(s, ref idx);
        }

        static void SkipWs(string s, ref int i)
        {
            while (i < s.Length && char.IsWhiteSpace(s[i])) i++;
        }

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
            i++; // '{'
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
            i++; // '['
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
            i++; // '"'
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
