using UnityEditor;
using UnityEngine;

// 自动配置跨平台（Windows + Android ARM64）音频与纹理导入策略：
// - 猫叫 WAV：DecompressOnLoad + ADPCM（零延迟池化播放）
// - BGM MP3：CompressedInMemory + Vorbis + preloadAudioData=true（Android LZ4 APK 下 100% 稳定秒播）
// - Bruno/AT 的 RGB 遮罩 lightMap：线性采样 (sRGB=false) 避免二次伽马压暗霓虹光效
// - 房间烘焙纹理：Android ASTC 6x6 + 最大 1024px（控制显存峰值）
public class PurrMewAssetPostprocessor : AssetPostprocessor
{
    void OnPreprocessAudio()
    {
        var ai = assetImporter as AudioImporter;
        if (ai == null) return;
        string p = assetPath.Replace('\\', '/');

        if (p.Contains("Resources/Audio/Meows/"))
        {
            var s = ai.defaultSampleSettings;
            s.loadType = AudioClipLoadType.DecompressOnLoad;
            s.compressionFormat = AudioCompressionFormat.ADPCM;
            s.preloadAudioData = true;
            ai.defaultSampleSettings = s;
            ai.forceToMono = true;
        }
        else if (p.Contains("Resources/Audio/Bgm/"))
        {
            var s = ai.defaultSampleSettings;
            s.loadType = AudioClipLoadType.CompressedInMemory;
            s.compressionFormat = AudioCompressionFormat.Vorbis;
            s.quality = 0.65f;
            s.preloadAudioData = true;
            ai.defaultSampleSettings = s;
        }
    }

    void OnPreprocessTexture()
    {
        var ti = assetImporter as TextureImporter;
        if (ti == null) return;
        string p = assetPath.Replace('\\', '/');

        if (p.Contains("PurrMew/Rooms/") && p.Contains("/Textures/"))
        {
            bool isLinearMask = p.Contains("/bruno/Textures/lightMap") || p.Contains("/at/Textures/lightMap");
            ti.textureType = TextureImporterType.Default;
            ti.sRGBTexture = !isLinearMask;
            ti.mipmapEnabled = true;
            ti.wrapMode = TextureWrapMode.Clamp;
            ti.maxTextureSize = 1024;

            var android = ti.GetPlatformTextureSettings("Android");
            android.overridden = true;
            android.maxTextureSize = 1024;
            android.format = TextureImporterFormat.ASTC_6x6;
            ti.SetPlatformTextureSettings(android);
        }
        else if (p.Contains("Resources/UI/") || p.Contains("Resources/Covers/"))
        {
            ti.textureType = TextureImporterType.Default;
            ti.sRGBTexture = true;
            ti.alphaIsTransparency = true;
            ti.mipmapEnabled = false;
            ti.npotScale = TextureImporterNPOTScale.None;
            ti.maxTextureSize = 1024;
            if (p.EndsWith("emoji_atlas.png") || p.EndsWith("pet_hand.png") || p.EndsWith("app_logo.png"))
            {
                ti.isReadable = true;
                ti.textureCompression = TextureImporterCompression.Uncompressed;
            }
        }
        else if (p.Contains("PurrMew/Cats/Textures/"))
        {
            // 猫脸五官图集：必须保持原图清晰度，禁压缩、禁 mipmap、各向异性过滤拉满
            ti.textureType = TextureImporterType.Default;
            ti.sRGBTexture = true;
            ti.alphaIsTransparency = false;
            ti.mipmapEnabled = false;
            ti.npotScale = TextureImporterNPOTScale.None;
            ti.wrapMode = TextureWrapMode.Clamp;
            ti.filterMode = FilterMode.Bilinear;
            ti.anisoLevel = 9;
            ti.maxTextureSize = 2048;
            ti.textureCompression = TextureImporterCompression.Uncompressed;

            var and = ti.GetPlatformTextureSettings("Android");
            and.overridden = true;
            and.maxTextureSize = 2048;
            and.format = TextureImporterFormat.RGBA32;
            and.textureCompression = TextureImporterCompression.Uncompressed;
            ti.SetPlatformTextureSettings(and);
        }
        else if (p.Contains("Assets/Icons/"))
        {
            ti.textureType = TextureImporterType.Default;
            ti.sRGBTexture = true;
            ti.alphaIsTransparency = true;
            ti.mipmapEnabled = false;
            ti.npotScale = TextureImporterNPOTScale.None;
            ti.maxTextureSize = 512;
            ti.isReadable = true;
            ti.textureCompression = TextureImporterCompression.Uncompressed;
        }
    }
}
