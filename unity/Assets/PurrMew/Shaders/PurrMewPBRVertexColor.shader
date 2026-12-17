Shader "PurrMew/PBRVertexColor"
{
    Properties
    {
        _Color ("Color", Color) = (1,1,1,1)
        _MainTex ("Albedo (RGB)", 2D) = "white" {}
        _Glossiness ("Smoothness", Range(0,1)) = 0.2
        _Metallic ("Metallic", Range(0,1)) = 0.0
        [HDR] _EmissionColor ("Emission", Color) = (0,0,0,0)
        _UseVertexColor ("Use Vertex Color", Range(0,1)) = 1.0
        _FlipBackNormal ("Flip Backface Normal", Range(0,1)) = 1.0
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull Mode", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 200
        Cull [_Cull]

        CGPROGRAM
        #pragma surface surf StandardVC fullforwardshadows addshadow
        #pragma target 3.0
        #include "UnityPBSLighting.cginc"

        sampler2D _MainTex;
        fixed4 _Color;
        half _Glossiness;
        half _Metallic;
        half4 _EmissionColor;
        half _UseVertexColor;
        half _FlipBackNormal;

        struct Input
        {
            float2 uv_MainTex;
            float4 color : COLOR;
            fixed facing : VFACE;
        };

        struct SurfaceOutputStandardVC
        {
            fixed3 Albedo;
            fixed3 Normal;
            half3 Emission;
            half Metallic;
            half Smoothness;
            half Occlusion;
            fixed Alpha;
            fixed Facing;
        };

        inline half4 LightingStandardVC(SurfaceOutputStandardVC s, float3 viewDir, UnityGI gi)
        {
            SurfaceOutputStandard std;
            std.Albedo = s.Albedo;
            std.Normal = (_FlipBackNormal > 0.5 && s.Facing < 0) ? -s.Normal : s.Normal;
            std.Emission = s.Emission;
            std.Metallic = s.Metallic;
            std.Smoothness = s.Smoothness;
            std.Occlusion = s.Occlusion;
            std.Alpha = s.Alpha;
            return LightingStandard(std, viewDir, gi);
        }

        inline void LightingStandardVC_GI(SurfaceOutputStandardVC s, UnityGIInput data, inout UnityGI gi)
        {
            SurfaceOutputStandard std;
            std.Albedo = s.Albedo;
            std.Normal = (_FlipBackNormal > 0.5 && s.Facing < 0) ? -s.Normal : s.Normal;
            std.Emission = s.Emission;
            std.Metallic = s.Metallic;
            std.Smoothness = s.Smoothness;
            std.Occlusion = s.Occlusion;
            std.Alpha = s.Alpha;
            LightingStandard_GI(std, data, gi);
        }

        void surf(Input IN, inout SurfaceOutputStandardVC o)
        {
            fixed4 tex = tex2D(_MainTex, IN.uv_MainTex);
            float3 vc = lerp(float3(1.0, 1.0, 1.0), IN.color.rgb, _UseVertexColor);
            o.Albedo = tex.rgb * _Color.rgb * vc;
            o.Metallic = _Metallic;
            o.Smoothness = _Glossiness;
            o.Emission = _EmissionColor.rgb;
            o.Occlusion = 1.0;
            o.Alpha = tex.a * _Color.a;
            o.Facing = IN.facing;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
