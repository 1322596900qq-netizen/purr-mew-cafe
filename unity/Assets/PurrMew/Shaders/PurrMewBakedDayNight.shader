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
            fixed4 _LightRColor;
            float _LightRStrength;
            fixed4 _LightGColor;
            float _LightGStrength;
            fixed4 _LightBColor;
            float _LightBStrength;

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

            fixed3 blendLighten(fixed3 baseCol, fixed3 blendCol, float opacity)
            {
                return lerp(baseCol, max(baseCol, blendCol), saturate(opacity));
            }

            fixed4 frag(v2f i) : SV_Target
            {
                if (_IvanMode > 0.5)
                {
                    fixed3 colPurple = tex2D(_DayTex, i.uv).rgb;
                    fixed3 colNeutral = tex2D(_NightTex, i.uv).rgb;
                    fixed3 dayC = lerp(colPurple, colNeutral * fixed3(1.05, 1.01, 1.08), 0.44);
                    fixed3 nightC = colPurple * fixed3(0.98, 0.94, 1.06);
                    return fixed4(lerp(dayC, nightC, _NightMix), 1.0);
                }

                fixed3 dayC = tex2D(_DayTex, i.uv).rgb;
                fixed3 nightC = tex2D(_NightTex, i.uv).rgb;
                fixed3 col = lerp(dayC, nightC, _NightMix);
                if (_HasLightMap > 0.5)
                {
                    fixed3 lm = tex2D(_LightMap, i.uv).rgb;
                    col = blendLighten(col, _LightRColor.rgb, lm.r * _LightRStrength);
                    col = blendLighten(col, _LightGColor.rgb, lm.g * _LightGStrength);
                    col = blendLighten(col, _LightBColor.rgb, lm.b * _LightBStrength);
                }
                return fixed4(col, 1.0);
            }
            ENDCG
        }
    }
    FallBack "Unlit/Texture"
}
