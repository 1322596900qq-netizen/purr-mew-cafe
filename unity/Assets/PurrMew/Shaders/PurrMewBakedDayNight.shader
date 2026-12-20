Shader "PurrMew/BakedDayNight"
{
    Properties
    {
        _DayTex ("Day Texture", 2D) = "white" {}
        _NightTex ("Night Texture", 2D) = "black" {}
        _LightMap ("LightMap (RGB)", 2D) = "black" {}
        _NightMix ("Night Mix", Range(0,1)) = 0.0
        _HasLightMap ("Has LightMap", Range(0,1)) = 0.0
        _UseUv2 ("Use UV2 (Ivan)", Range(0,1)) = 0.0
        _IvanMode ("Ivan Blend Mode", Range(0,1)) = 0.0
        _LightRColor ("Light R Color", Color) = (1, 0.067, 0.369, 1)
        _LightRStrength ("Light R Strength", Float) = 1.0
        _LightGColor ("Light G Color", Color) = (1, 0.404, 0, 1)
        _LightGStrength ("Light G Strength", Float) = 1.0
        _LightBColor ("Light B Color", Color) = (0, 0.51, 1, 1)
        _LightBStrength ("Light B Strength", Float) = 1.0
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull Mode", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 100
        Cull [_Cull]

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            sampler2D _DayTex;
            sampler2D _NightTex;
            sampler2D _LightMap;
            float _NightMix;
            float _HasLightMap;
            float _UseUv2;
            float _IvanMode;
            float4 _LightRColor;
            float _LightRStrength;
            float4 _LightGColor;
            float _LightGStrength;
            float4 _LightBColor;
            float _LightBStrength;
            float _PurrFarewellDim;

            struct appdata
            {
                float4 vertex : POSITION;
                float2 uv0 : TEXCOORD0;
                float2 uv1 : TEXCOORD1;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float2 uv : TEXCOORD0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = (_UseUv2 > 0.5) ? v.uv1 : v.uv0;
                return o;
            }

            // 与 Web Three.js ShaderMaterial 完全一致：在 sRGB 空间执行 Lighten 混合再回转线性输出
            float3 blendLighten(float3 baseCol, float3 blendCol, float opacity)
            {
                return lerp(baseCol, max(baseCol, blendCol), saturate(opacity));
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float dim = (_PurrFarewellDim <= 0.001) ? 1.0 : _PurrFarewellDim;
                if (_IvanMode > 0.5)
                {
                    float3 colPurple = LinearToGammaSpace(tex2D(_DayTex, i.uv).rgb);
                    float3 colNeutral = LinearToGammaSpace(tex2D(_NightTex, i.uv).rgb);
                    float3 dayC = lerp(colPurple, colNeutral * float3(1.06, 1.02, 1.09), 0.46);
                    float3 nightC = colPurple * float3(0.98, 0.94, 1.06);
                    float3 outSrgb = lerp(dayC, nightC, _NightMix) * lerp(0.08, 1.02, dim);
                    return fixed4(GammaToLinearSpace(saturate(outSrgb)), 1.0);
                }

                float3 daySrgb = LinearToGammaSpace(tex2D(_DayTex, i.uv).rgb);
                float3 nightSrgb = LinearToGammaSpace(tex2D(_NightTex, i.uv).rgb);
                float3 col = lerp(daySrgb, nightSrgb, _NightMix);
                if (_HasLightMap > 0.5)
                {
                    float3 lm = tex2D(_LightMap, i.uv).rgb;
                    float3 rCol = LinearToGammaSpace(_LightRColor.rgb);
                    float3 gCol = LinearToGammaSpace(_LightGColor.rgb);
                    float3 bCol = LinearToGammaSpace(_LightBColor.rgb);
                    col = blendLighten(col, rCol, lm.r * _LightRStrength);
                    col = blendLighten(col, gCol, lm.g * _LightGStrength);
                    col = blendLighten(col, bCol, lm.b * _LightBStrength);
                }
                col *= lerp(0.08, 1.03, dim);
                return fixed4(GammaToLinearSpace(saturate(col)), 1.0);
            }
            ENDCG
        }
    }
    FallBack "Unlit/Texture"
}
