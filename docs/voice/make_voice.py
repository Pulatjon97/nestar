# Makes the Uzbek voice-over for Nestar-Property-APIs.mp4: one MP3 per caption line (001.mp3 ... 075.mp3).
# Run once:   pip3 install edge-tts
# Then:       python3 make_voice.py            (male voice, Sardor)
#        or:  python3 make_voice.py madina     (female voice, Madina)
import asyncio, json, os, sys
import edge_tts

here = os.path.dirname(os.path.abspath(__file__))
voice = "uz-UZ-MadinaNeural" if (len(sys.argv) > 1 and sys.argv[1].lower().startswith("m")) else "uz-UZ-SardorNeural"
lines = json.load(open(os.path.join(here, "lines.json"), encoding="utf-8"))


async def main():
    for i, text in enumerate(lines, 1):
        out = os.path.join(here, f"{i:03d}.mp3")
        if os.path.exists(out) and os.path.getsize(out) > 0:
            continue
        await edge_tts.Communicate(text, voice, rate="+0%").save(out)
        print(f"{i}/{len(lines)}  {text[:60]}")
    print(f"Done: {len(lines)} files with {voice}. Tell Claude they are ready.")

asyncio.run(main())
