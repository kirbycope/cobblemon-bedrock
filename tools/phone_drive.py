"""Drives Minecraft on an Android phone over adb: screenshots, taps and reading the screen, for the phone memory runs.

    python tools/phone_drive.py shot NAME           # captures/phone_NAME.png, the phone's screen as it is
    python tools/phone_drive.py tap X Y             # in the screenshot's pixels (landscape, 2400x1080 on the Moto G)
    python tools/phone_drive.py text WORD [WORD...] # where a line containing one of the words is, by Windows' OCR
    python tools/phone_drive.py start | stop        # Minecraft, from cold / force-stopped

The phone needs USB debugging on and this PC allowed. With more than one device attached, set ANDROID_SERIAL.
Text is found with the same Windows OCR as client_drive.py (tools/ocr.ps1), so a button is pressed by its label and
never by where it sat last time.
"""
import os
import subprocess
import sys
import time

TOOLS = os.path.dirname(os.path.abspath(__file__))
CAPTURES = os.path.join(os.path.dirname(TOOLS), "captures")
PACKAGE = "com.mojang.minecraftpe"


def adb(*args: str, binary: bool = False, check: bool = True):
    """Runs adb with args and returns its output (bytes when binary)."""
    done = subprocess.run(["adb", *args], capture_output=True, text=not binary, stdin=subprocess.DEVNULL)
    if check and done.returncode != 0:
        sys.exit(f"adb {' '.join(args)} failed: {done.stderr}")
    return done.stdout


def shot(name: str) -> str:
    """Saves the phone's screen to captures/phone_<name>.png and returns the path."""
    os.makedirs(CAPTURES, exist_ok=True)
    path = os.path.join(CAPTURES, f"phone_{name}.png")
    with open(path, "wb") as file: file.write(adb("exec-out", "screencap", "-p", binary=True))
    return path


def tap(x: int, y: int) -> None:
    """A touch held for 150 ms: Minecraft ignores `input tap`, whose press and release land in the same frame."""
    adb("shell", "input", "swipe", str(x), str(y), str(x), str(y), "150")


def lines(name: str = "ocr"):
    """Every line of text on the screen as (x, y, w, h, text)."""
    out = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", os.path.join(TOOLS, "ocr.ps1"), "-Path", shot(name)],
                         capture_output=True, text=True, encoding="utf-8", errors="replace", stdin=subprocess.DEVNULL).stdout
    found = []
    for line in (out or "").splitlines():
        box, _, text = line.partition("\t")
        try: x, y, w, h = map(int, box.split(","))
        except ValueError: continue
        found.append((x, y, w, h, text))
    return found


def find_text(names):
    """The centre of the first line containing one of names (lower case), and its text, or None."""
    for x, y, w, h, text in lines():
        if any(n in text.lower() for n in names): return x + w // 2, y + h // 2, text
    return None


def tap_text(names, wait: float = 0.0, tries: int = 1) -> bool:
    """Taps the first line containing one of names, looking up to tries times wait seconds apart; False if never seen."""
    for n in range(tries):
        spot = find_text(names)
        if spot:
            tap(spot[0], spot[1]); return True
        if n + 1 < tries: time.sleep(wait)
    return False


def start() -> None:
    adb("shell", "am", "force-stop", PACKAGE)
    adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1")


def stop() -> None:
    adb("shell", "am", "force-stop", PACKAGE)


def pid() -> int:
    out = adb("shell", "pidof", PACKAGE, check=False).strip()
    return int(out.split()[0]) if out else 0


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else ""
    if what == "shot": print(shot(sys.argv[2]))
    elif what == "tap": tap(int(sys.argv[2]), int(sys.argv[3]))
    elif what == "text": print(find_text([w.lower() for w in sys.argv[2:]]))
    elif what == "lines":
        for line in lines(): print(*line)
    elif what == "start": start()
    elif what == "stop": stop()
    else: sys.exit(__doc__)
