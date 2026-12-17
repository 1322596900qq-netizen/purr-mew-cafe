using UnityEngine;

// Procedural feline audio synthesizer ported from rigged_cat_controller.js (WebAudio -> Unity AudioClip).
// Zero external audio asset dependencies; works offline on Windows, Android, and WebGL.
public static class CatAudioSynth
{
    const int SampleRate = 22050;
    static AudioClip s_meow;
    static AudioClip s_purr;
    static AudioClip s_munch;
    static AudioClip s_scratch;
    static AudioClip s_burp;

    public static AudioClip GetMeow()
    {
        if (s_meow != null) return s_meow;
        int len = Mathf.RoundToInt(SampleRate * 0.44f);
        float[] data = new float[len];
        float phase = 0f;
        for (int i = 0; i < len; i++)
        {
            float t = (float)i / SampleRate;
            float freq;
            if (t < 0.14f) freq = 520f * Mathf.Pow(860f / 520f, t / 0.14f);
            else if (t < 0.36f) freq = 860f * Mathf.Pow(600f / 860f, (t - 0.14f) / 0.22f);
            else freq = 600f;

            phase += 2f * Mathf.PI * freq / SampleRate;
            // Soft triangle + subtle harmonic for sweet cat voice
            float tri = (2f / Mathf.PI) * Mathf.Asin(Mathf.Sin(phase));
            float env = t < 0.05f ? (t / 0.05f) : Mathf.Exp(-(t - 0.05f) * 8.5f);
            data[i] = tri * env * 0.24f;
        }
        s_meow = AudioClip.Create("CatMeow", len, 1, SampleRate, false);
        s_meow.SetData(data, 0);
        return s_meow;
    }

    public static AudioClip GetPurr()
    {
        if (s_purr != null) return s_purr;
        int len = Mathf.RoundToInt(SampleRate * 1.05f);
        float[] data = new float[len];
        for (int i = 0; i < len; i++)
        {
            float t = (float)i / SampleRate;
            float carrier = Mathf.Sin(2f * Mathf.PI * 28f * t) + 0.45f * Mathf.Sin(2f * Mathf.PI * 56f * t);
            float lfo = 0.55f + 0.45f * Mathf.Sin(2f * Mathf.PI * 24f * t);
            float env;
            if (t < 0.15f) env = t / 0.15f;
            else if (t < 0.75f) env = Mathf.Lerp(1f, 0.72f, (t - 0.15f) / 0.60f);
            else env = 0.72f * Mathf.Max(0f, 1f - (t - 0.75f) / 0.30f);
            data[i] = carrier * lfo * env * 0.16f;
        }
        s_purr = AudioClip.Create("CatPurr", len, 1, SampleRate, false);
        s_purr.SetData(data, 0);
        return s_purr;
    }

    public static AudioClip GetMunch()
    {
        if (s_munch != null) return s_munch;
        int len = Mathf.RoundToInt(SampleRate * 0.08f);
        float[] data = new float[len];
        float phase = 0f;
        for (int i = 0; i < len; i++)
        {
            float t = (float)i / SampleRate;
            float freq = 190f * Mathf.Pow(95f / 190f, Mathf.Clamp01(t / 0.06f));
            phase += 2f * Mathf.PI * freq / SampleRate;
            float tri = (2f / Mathf.PI) * Mathf.Asin(Mathf.Sin(phase));
            float env = t < 0.012f ? (t / 0.012f) : Mathf.Exp(-(t - 0.012f) * 48f);
            data[i] = tri * env * 0.18f;
        }
        s_munch = AudioClip.Create("CatMunch", len, 1, SampleRate, false);
        s_munch.SetData(data, 0);
        return s_munch;
    }

    public static AudioClip GetScratch()
    {
        if (s_scratch != null) return s_scratch;
        int len = Mathf.RoundToInt(SampleRate * 0.075f);
        float[] data = new float[len];
        uint seed = 202604u;
        float prev = 0f;
        for (int i = 0; i < len; i++)
        {
            seed = seed * 1664525u + 1013904223u;
            float n = ((seed >> 8) / 16777215f) * 2f - 1f;
            float env = 1f - (float)i / len;
            float hp = n - prev * 0.65f;
            prev = n;
            data[i] = hp * env * 0.10f;
        }
        s_scratch = AudioClip.Create("CatScratch", len, 1, SampleRate, false);
        s_scratch.SetData(data, 0);
        return s_scratch;
    }

    public static AudioClip GetBurp()
    {
        if (s_burp != null) return s_burp;
        int len = Mathf.RoundToInt(SampleRate * 0.25f);
        float[] data = new float[len];
        float phase = 0f;
        for (int i = 0; i < len; i++)
        {
            float t = (float)i / SampleRate;
            float freq = t < 0.11f
                ? 260f * Mathf.Pow(490f / 260f, t / 0.11f)
                : 490f * Mathf.Pow(350f / 490f, Mathf.Clamp01((t - 0.11f) / 0.11f));
            phase += 2f * Mathf.PI * freq / SampleRate;
            float env = t < 0.04f ? (t / 0.04f) : Mathf.Exp(-(t - 0.04f) * 15f);
            data[i] = Mathf.Sin(phase) * env * 0.16f;
        }
        s_burp = AudioClip.Create("CatBurp", len, 1, SampleRate, false);
        s_burp.SetData(data, 0);
        return s_burp;
    }
}
