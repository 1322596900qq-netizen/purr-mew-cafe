Shader "PurrMew/PBRGlass"
{
    Properties
    {
        _Color ("Color", Color) = (0.7, 0.85, 0.9, 0.4)
        _Glossiness ("Smoothness", Range(0,1)) = 0.95
        _Metallic ("Metallic", Range(0,1)) = 0.0
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull Mode", Float) = 0
    }
    SubShader
    {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" }
        LOD 200
        Cull [_Cull]
        ZWrite Off

        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows alpha:fade
        #pragma target 3.0

        fixed4 _Color;
        half _Glossiness;
        half _Metallic;

        struct Input
        {
            float3 viewDir;
        };

        void surf(Input IN, inout SurfaceOutputStandard o)
        {
            o.Albedo = _Color.rgb;
            o.Metallic = _Metallic;
            o.Smoothness = _Glossiness;
            // Subtle Fresnel boost so glass & water catch sky highlights nicely
            half ndotv = saturate(dot(normalize(IN.viewDir), o.Normal));
            half fresnel = pow(1.0 - ndotv, 3.0);
            o.Alpha = saturate(_Color.a + fresnel * 0.25);
        }
        ENDCG
    }
    FallBack "Transparent/Diffuse"
}
