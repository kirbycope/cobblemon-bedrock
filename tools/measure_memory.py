"""Samples the memory of the Minecraft client and the Bedrock Dedicated Server once a second, to see what a pack costs
to load.

    python tools/measure_memory.py --out captures/memory/ex.csv --seconds 600
    python tools/measure_memory.py --adb --out captures/memory/phone_ex.csv --seconds 600   # Minecraft on a phone

Writes one CSV row a second (time, process, working set, private bytes, both in MB) and prints a line each time a
process sets a new peak, then the peaks at the end. Windows keeps each process's own peak working set and peak commit
(psutil's peak_wset and peak_pagefile), so the peaks are exact even between samples. Stop it with Ctrl+C or let
--seconds run out.

The client's textures are not in either number on a PC with a graphics card of its own: they sit in its video memory.
A phone has no such memory, so there textures come out of the same RAM as everything else. The GPU columns are the
client's video memory from Windows' GPU Process Memory counters (dedicated: the card's own; shared: system RAM the GPU
maps), read by a PowerShell loop alongside, so a change to the textures can be measured as well.

--adb measures Minecraft on an Android phone over USB debugging instead (tools/phone_drive.py drives it), from
`dumpsys meminfo` every --every seconds (each read takes about a second on a slow phone): the game's PSS, its swapped
PSS, Graphics (the GPU's textures and buffers, which a phone takes from the same RAM), the native memory Minecraft's
own allocator shows as Unknown, and the phone's MemAvailable. A process that disappears between samples was killed,
usually by Android's low-memory killer, and is reported as such with the kill line from logcat.
"""
import argparse
import csv
import os
import re
import subprocess
import threading
import time

NAMES = ("Minecraft.Windows.exe", "bedrock_server.exe")
MB = 1024 * 1024
GPU_LOOP = ("while ($true) { foreach ($c in Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory) {"
            " if ($c.Name -match '^pid_(\\d+)_') { [Console]::Out.WriteLine(\"$($Matches[1]) $($c.DedicatedUsage) $($c.SharedUsage)\") } }"
            " [Console]::Out.WriteLine('end'); [Console]::Out.Flush(); Start-Sleep -Milliseconds 500 }")


def gpu_sampler(gpu: dict) -> subprocess.Popen:
    """{pid: (dedicated MB, shared MB)}, kept current by a PowerShell child for as long as it runs."""
    child = subprocess.Popen(["powershell", "-NoProfile", "-Command", GPU_LOOP], stdout=subprocess.PIPE, text=True)

    def read() -> None:
        batch: dict = {}
        for line in child.stdout:
            parts = line.split()
            if parts == ["end"]:
                gpu.clear(); gpu.update(batch); batch = {}
            elif len(parts) == 3:
                pid, dedicated, shared = int(parts[0]), int(parts[1]) // MB, int(parts[2]) // MB
                old = batch.get(pid, (0, 0))
                batch[pid] = (old[0] + dedicated, old[1] + shared)   # one row per adapter
    threading.Thread(target=read, daemon=True).start()
    return child


PHONE_PACKAGE = "com.mojang.minecraftpe"
PHONE_FIELDS = (("pss_mb", r"TOTAL PSS:\s+(\d+)"), ("swap_pss_mb", r"TOTAL SWAP PSS:\s+(\d+)"), ("rss_mb", r"TOTAL RSS:\s+(\d+)"),
                ("graphics_mb", r"Graphics:\s+(\d+)"), ("gl_mtrack_mb", r"\n\s+GL mtrack\s+(\d+)"), ("unknown_mb", r"\n\s+Unknown\s+(\d+)"),
                ("native_heap_mb", r"Native Heap:\s+(\d+)"))


def adb(*args: str) -> str:
    return subprocess.run(["adb", *args], capture_output=True, text=True, encoding="utf-8", errors="replace", stdin=subprocess.DEVNULL).stdout


def phone(args) -> None:
    """The --adb mode: Minecraft's memory on the phone, one row every --every seconds."""
    peaks: dict = {}
    seen_pid = 0
    start = time.time()
    with open(args.out, "w", newline="", encoding="utf-8") as file:
        out = csv.writer(file)
        out.writerow(["seconds", "pid", *(name for name, _ in PHONE_FIELDS), "mem_available_mb"])
        try:
            while time.time() - start < args.seconds:
                tick = time.time()
                pid = adb("shell", "pidof", PHONE_PACKAGE).strip()
                available = re.search(r"MemAvailable:\s+(\d+)", adb("shell", "cat", "/proc/meminfo"))
                available_mb = int(available.group(1)) // 1024 if available else ""
                if not pid:
                    if seen_pid:
                        kills = [line for line in adb("logcat", "-d", "-t", "2000").splitlines()
                                 if PHONE_PACKAGE in line and re.search(r"lowmemorykiller|lmkd|Kill '|has died", line)]
                        print(f"{round(time.time() - start):5}s Minecraft pid {seen_pid} is gone", *(kills[-3:] or ["(no kill line in logcat)"]), sep="\n  ", flush=True)
                        seen_pid = 0
                    out.writerow([round(time.time() - start), 0] + [""] * len(PHONE_FIELDS) + [available_mb])
                else:
                    pid = pid.split()[0]
                    if pid != seen_pid:
                        print(f"{round(time.time() - start):5}s Minecraft is pid {pid}", flush=True)
                        seen_pid = pid
                    text = adb("shell", "dumpsys", "meminfo", pid)
                    values = []
                    for name, pattern in PHONE_FIELDS:
                        found = re.search(pattern, text)
                        values.append(int(found.group(1)) // 1024 if found else "")
                    row = [round(time.time() - start), pid, *values, available_mb]
                    out.writerow(row)
                    for (name, _), value in zip(PHONE_FIELDS, values):
                        if value == "": continue
                        if name == "pss_mb" and value > peaks.get(name, 0) + 128:
                            print(f"{row[0]:5}s PSS {value} MB, graphics {values[3]} MB, swapped {values[1]} MB, phone free {available_mb} MB", flush=True)
                        peaks[name] = max(peaks.get(name, 0), value)
                    if available_mb != "": peaks["lowest_mem_available_mb"] = min(peaks.get("lowest_mem_available_mb", 1 << 30), available_mb)
                file.flush()
                time.sleep(max(0.0, args.every - (time.time() - tick)))
        except KeyboardInterrupt:
            pass
    print("PEAK " + ", ".join(f"{name} {value}" for name, value in peaks.items()))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--seconds", type=float, default=600)
    parser.add_argument("--adb", action="store_true", help="measure Minecraft on the Android phone attached over adb")
    parser.add_argument("--every", type=float, default=3, help="seconds between phone samples")
    args = parser.parse_args()
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    if args.adb: return phone(args)
    import psutil
    peaks: dict = {}
    gpu_peaks: dict = {}
    gpu: dict = {}
    sampler = gpu_sampler(gpu)
    start = time.time()
    with open(args.out, "w", newline="", encoding="utf-8") as file:
        out = csv.writer(file)
        out.writerow(["seconds", "process", "pid", "working_set_mb", "private_mb", "peak_working_set_mb", "peak_private_mb",
                      "gpu_dedicated_mb", "gpu_shared_mb"])
        try:
            while time.time() - start < args.seconds:
                for proc in psutil.process_iter(["name", "pid"]):
                    if proc.info["name"] not in NAMES: continue
                    try: info = proc.memory_info()
                    except psutil.Error: continue
                    dedicated, shared = gpu.get(proc.info["pid"], (0, 0))
                    row = [round(time.time() - start), proc.info["name"], proc.info["pid"], info.rss // MB, info.private // MB,
                           info.peak_wset // MB, info.peak_pagefile // MB, dedicated, shared]
                    out.writerow(row)
                    key = (proc.info["name"], proc.info["pid"])
                    if row[5] > peaks.get(key, (0, 0))[0] + 256 or row[6] > peaks.get(key, (0, 0))[1] + 256:
                        print(f"{row[0]:5}s {row[1]} pid {row[2]}: working set {row[3]} MB, private {row[4]} MB, "
                              f"peaks {row[5]} / {row[6]} MB, GPU {dedicated} + {shared} MB", flush=True)
                        peaks[key] = (row[5], row[6])
                    peaks[key] = (max(peaks.get(key, (0, 0))[0], row[5]), max(peaks.get(key, (0, 0))[1], row[6]))
                    gpu_peaks[key] = (max(gpu_peaks.get(key, (0, 0))[0], dedicated), max(gpu_peaks.get(key, (0, 0))[1], shared))
                file.flush()
                time.sleep(1)
        except KeyboardInterrupt:
            pass
        finally:
            sampler.kill()
    for (name, pid), (wset, private) in peaks.items():
        dedicated, shared = gpu_peaks.get((name, pid), (0, 0))
        print(f"PEAK {name} pid {pid}: working set {wset} MB, private {private} MB, GPU dedicated {dedicated} MB, shared {shared} MB")


if __name__ == "__main__":
    main()
