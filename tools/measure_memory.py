"""Samples the memory of the Minecraft client and the Bedrock Dedicated Server once a second, to see what a pack costs
to load.

    python tools/measure_memory.py --out captures/memory/ex.csv --seconds 600

Writes one CSV row a second (time, process, working set, private bytes, both in MB) and prints a line each time a
process sets a new peak, then the peaks at the end. Windows keeps each process's own peak working set and peak commit
(psutil's peak_wset and peak_pagefile), so the peaks are exact even between samples. Stop it with Ctrl+C or let
--seconds run out.
"""
import argparse
import csv
import os
import time

import psutil

NAMES = ("Minecraft.Windows.exe", "bedrock_server.exe")
MB = 1024 * 1024


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--seconds", type=float, default=600)
    args = parser.parse_args()
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    peaks: dict = {}
    start = time.time()
    with open(args.out, "w", newline="", encoding="utf-8") as file:
        out = csv.writer(file)
        out.writerow(["seconds", "process", "pid", "working_set_mb", "private_mb", "peak_working_set_mb", "peak_private_mb"])
        try:
            while time.time() - start < args.seconds:
                for proc in psutil.process_iter(["name", "pid"]):
                    if proc.info["name"] not in NAMES: continue
                    try: info = proc.memory_info()
                    except psutil.Error: continue
                    row = [round(time.time() - start), proc.info["name"], proc.info["pid"], info.rss // MB, info.private // MB,
                           info.peak_wset // MB, info.peak_pagefile // MB]
                    out.writerow(row)
                    key = (proc.info["name"], proc.info["pid"])
                    if row[5] > peaks.get(key, (0, 0))[0] + 256 or row[6] > peaks.get(key, (0, 0))[1] + 256:
                        print(f"{row[0]:5}s {row[1]} pid {row[2]}: working set {row[3]} MB, private {row[4]} MB, "
                              f"peaks {row[5]} / {row[6]} MB", flush=True)
                        peaks[key] = (row[5], row[6])
                    peaks[key] = (max(peaks.get(key, (0, 0))[0], row[5]), max(peaks.get(key, (0, 0))[1], row[6]))
                file.flush()
                time.sleep(1)
        except KeyboardInterrupt:
            pass
    for (name, pid), (wset, private) in peaks.items():
        print(f"PEAK {name} pid {pid}: working set {wset} MB, private {private} MB")


if __name__ == "__main__":
    main()
