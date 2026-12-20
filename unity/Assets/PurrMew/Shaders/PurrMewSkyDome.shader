Shader "PurrMew/SkyDome"
{
    Properties
    {
        _NightMix ("Night Mix", Range(0,1)) = 0.0
        _TimeOffset ("Time Offset", Float) = 0.0
    }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" }
        Cull Front
        ZWrite Off
        Lighting Off

        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"

            float _NightMix;
            float _TimeOffset;
            float _PurrFarewellDim;
            float4 _SunDir;
            float4 _MoonDir;

            struct appdata
            {
                float4 vertex : POSITION;
            };

            struct v2f
            {
                float4 pos : SV_POSITION;
                float3 localDir : TEXCOORD0;
            };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.localDir = normalize(v.vertex.xyz);
                return o;
            }

            float hash21(float2 p)
            {
                p = frac(p * float2(123.34, 456.21));
                p += dot(p, p + 45.32);
                return frac(p.x * p.y);
            }

            float noise2(float2 p)
            {
                float2 i = floor(p);
                float2 f = frac(p);
                float2 u = f * f * (3.0 - 2.0 * f);
                float a = hash21(i);
                float b = hash21(i + float2(1.0, 0.0));
                float c = hash21(i + float2(0.0, 1.0));
                float d = hash21(i + float2(1.0, 1.0));
                return lerp(lerp(a, b, u.x), lerp(c, d, u.x), u.y);
            }

            float fbm(float2 p)
            {
                float v = 0.0;
                float amp = 0.5;
                float2x2 rot = float2x2(0.80, -0.60, 0.60, 0.80);
                for (int i = 0; i < 4; i++)
                {
                    v += amp * noise2(p);
                    p = mul(rot, p) * 2.04 + float2(17.1, 31.7);
                    amp *= 0.5;
                }
                return v;
            }

            fixed4 frag(v2f i) : SV_Target
            {
                float3 rawDir = normalize(i.localDir);
                // Tilt horizon cleanly for isometric ~30 deg downward camera while keeping full 3D orbit parallax!
                float3 dir = normalize(float3(rawDir.x, rawDir.y + 0.68, rawDir.z));
                float h = saturate(dir.y * 1.15);
                float t = _Time.y + _TimeOffset;
                float nm = saturate(_NightMix);
                float sunset = sin(nm * 3.14159265);

                // ---- 1. Smooth Ghibli Atmospheric Gradient (Vivid Blue Sky / Rose Sunset / Velvet Starry Night) ----
                float3 dayHorizon = float3(0.66, 0.85, 0.99);
                float3 dayMid     = float3(0.34, 0.68, 0.97);
                float3 dayZenith  = float3(0.16, 0.46, 0.88);
                float3 daySky = lerp(dayHorizon, dayMid, smoothstep(0.0, 0.42, h));
                daySky = lerp(daySky, dayZenith, smoothstep(0.35, 0.92, h));

                float3 nightHorizon = float3(0.13, 0.17, 0.35);
                float3 nightMid     = float3(0.06, 0.10, 0.26);
                float3 nightZenith  = float3(0.025, 0.04, 0.14);
                float3 nightSky = lerp(nightHorizon, nightMid, smoothstep(0.0, 0.40, h));
                nightSky = lerp(nightSky, nightZenith, smoothstep(0.35, 0.95, h));

                float3 sky = lerp(daySky, nightSky, nm);

                // Warm rose-apricot twilight band during natural day<->night transition
                float horizonBand = exp(-abs(dir.y - 0.14) * 5.0);
                float3 sunsetCol = lerp(float3(0.99, 0.62, 0.42), float3(0.84, 0.44, 0.62), smoothstep(0.08, 0.45, h));
                sky = lerp(sky, sunsetCol, sunset * horizonBand * 0.68);

                // ---- 2. Glowing Sun (Day) & Glowing Crescent Moon (Night) ----
                float3 sunDir  = length(_SunDir.xyz) > 0.1 ? normalize(_SunDir.xyz) : normalize(float3(-0.84, 0.44, -0.32));
                float3 moonDir = length(_MoonDir.xyz) > 0.1 ? normalize(_MoonDir.xyz) : normalize(float3(-0.40, 0.44, -0.80));

                float sunVis = saturate(1.0 - nm * 1.45);
                if (sunVis > 0.001)
                {
                    float sd = max(0.0, dot(dir, sunDir));
                    float sunHalo = pow(sd, 7.0) * 0.42 + pow(sd, 42.0) * 0.62;
                    float sunDisc = smoothstep(0.9950, 0.9984, sd);
                    sky += float3(1.0, 0.92, 0.72) * sunHalo * sunVis;
                    sky = lerp(sky, float3(1.0, 0.99, 0.92), sunDisc * sunVis * 0.98);
                }

                float moonVis = smoothstep(0.32, 0.92, nm);
                if (moonVis > 0.001)
                {
                    float md = max(0.0, dot(dir, moonDir));
                    float moonGlow = pow(md, 14.0) * 0.30 + pow(md, 80.0) * 0.50;
                    sky += float3(0.72, 0.84, 1.0) * moonGlow * moonVis;

                    // Crisp luminous crescent moon
                    float moonMask = smoothstep(0.9955, 0.9978, md);
                    float3 moonOff = normalize(moonDir + float3(0.036, 0.022, 0.0));
                    float shadowMask = smoothstep(0.9952, 0.9976, dot(dir, moonOff));
                    float crescent = saturate(moonMask - shadowMask * 0.90);
                    float earthshine = moonMask * 0.18;
                    sky = lerp(sky, float3(0.99, 0.97, 0.86), saturate(crescent + earthshine) * moonVis);
                }

                // ---- 3. Twinkling Starfield (Night) ----
                if (moonVis > 0.01 && dir.y > 0.04)
                {
                    float2 starUV = float2(atan2(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0)));
                    float2 cell = floor(starUV * 62.0);
                    float2 local = frac(starUV * 62.0) - 0.5;
                    float rnd = hash21(cell);
                    if (rnd > 0.935)
                    {
                        float dStar = length(local);
                        float twinkle = 0.60 + 0.40 * sin(t * (1.8 + frac(rnd * 97.3) * 3.0) + rnd * 62.8);
                        float starB = smoothstep(0.28, 0.02, dStar) * twinkle * smoothstep(0.04, 0.24, dir.y);
                        float3 starCol = lerp(float3(0.84, 0.92, 1.0), float3(1.0, 0.95, 0.80), frac(rnd * 19.7));
                        sky += starCol * starB * moonVis * 1.15;
                    }
                }

                // ---- 4. Drifting Layered Volumetric-Feel Billowy Clouds ----
                if (dir.y > 0.01)
                {
                    float2 cloudUV = dir.xz / (dir.y + 0.36);
                    float2 drift1 = float2(t * 0.014, t * 0.005);
                    float2 drift2 = float2(-t * 0.008, t * 0.010);

                    float c1 = fbm(cloudUV * 0.92 + drift1);
                    float c2 = fbm(cloudUV * 2.05 + drift2 + float2(4.2, 1.7));
                    float cloudShape = c1 * 0.70 + c2 * 0.30;
                    float cloudMask = smoothstep(0.43, 0.69, cloudShape);
                    cloudMask *= smoothstep(0.02, 0.20, dir.y) * smoothstep(0.98, 0.45, dir.y);

                    float cLit = fbm(cloudUV * 0.92 + drift1 + float2(-0.09, -0.06));
                    float shade = smoothstep(0.35, 0.70, cLit);

                    float3 dayCloudHi  = float3(1.00, 0.99, 0.97);
                    float3 dayCloudLo  = float3(0.65, 0.79, 0.94);
                    float3 dayCloud    = lerp(dayCloudLo, dayCloudHi, shade);
                    dayCloud = lerp(dayCloud, float3(1.0, 0.80, 0.68), sunset * 0.68);

                    float3 nightCloudHi = float3(0.28, 0.35, 0.56);
                    float3 nightCloudLo = float3(0.11, 0.15, 0.30);
                    float3 nightCloud   = lerp(nightCloudLo, nightCloudHi, shade);

                    float3 cloudCol = lerp(dayCloud, nightCloud, nm);
                    float cloudOpacity = lerp(0.92, 0.42, nm);
                    sky = lerp(sky, cloudCol, cloudMask * cloudOpacity);
                }

                float dim = (_PurrFarewellDim <= 0.001) ? 1.0 : _PurrFarewellDim;
                sky *= lerp(0.08, 1.0, dim);

                // Convert artistic sRGB sky to Linear output buffer cleanly
                return fixed4(GammaToLinearSpace(saturate(sky)), 1.0);
            }
            ENDCG
        }
    }
    Fallback Off
}
