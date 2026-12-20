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
        _AlphaCutoff ("Alpha Cutoff", Range(0,1)) = 0.0
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull Mode", Float) = 0
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 200
        Cull [_Cull]

        CGPROGRAM
        #pragma surface surf StandardVC fullforwardshadows addshadow finalcolor:ApplyACES
        #pragma target 3.0
        #include "UnityPBSLighting.cginc"

        sampler2D _MainTex;
        fixed4 _Color;
        half _Glossiness;
        half _Metallic;
        half4 _EmissionColor;
        half _UseVertexColor;
        half _FlipBackNormal;
        half _AlphaCutoff;

        // Global lighting vibrancy / bounce fill controlled by RoomManager (matches Web ACESFilmic brightness!)
        half _PurrAmbientLift;
        half _PurrFarewellDim;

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
            fixed alpha = tex.a * _Color.a;
            if (_AlphaCutoff > 0.001)
            {
                clip(alpha - _AlphaCutoff);
            }
            float3 vc = lerp(float3(1.0, 1.0, 1.0), IN.color.rgb, _UseVertexColor);
            float3 rawAlb = tex.rgb * _Color.rgb * vc;

            // Gentle filmic vibrancy lift (+12% chroma) so colors stay crisp & lively like Web ACESFilmic
            float luma = dot(rawAlb, float3(0.2126, 0.7152, 0.0722));
            float3 vividAlb = saturate(lerp(float3(luma, luma, luma), rawAlb, 1.12));

            float dim = (_PurrFarewellDim <= 0.001) ? 1.0 : _PurrFarewellDim;
            float lift = (_PurrAmbientLift <= 0.001) ? 0.16 : _PurrAmbientLift;

            o.Albedo = vividAlb;
            o.Metallic = _Metallic;
            o.Smoothness = _Glossiness;
            // Soft warm bounce fill prevents dark muddy shadows on back-facing walls/furniture!
            o.Emission = _EmissionColor.rgb * dim + vividAlb * (lift * dim);
            o.Occlusion = 1.0;
            o.Alpha = alpha;
            o.Facing = IN.facing;
        }

        // Smooth ACES Filmic highlight rolloff (matches Web THREE.ACESFilmicToneMapping, prevents bright white blowout!)
        void ApplyACES(Input IN, SurfaceOutputStandardVC o, inout fixed4 color)
        {
            float3 x = max(color.rgb, 0.0) * 0.92;
            float3 mapped = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
            color.rgb = saturate(mapped);
        }
        ENDCG
    }
    FallBack "Diffuse"
}
