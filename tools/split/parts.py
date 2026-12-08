"""The parts cobblemon-bedrock is split into (parts.json beside this file) and the markers that tie script code to an add-on.

Until an add-on is extracted into a pack of its own, the code it has in Cobblemon's scripts is marked where it stands:

    // #part rctmod                     a line of its own: this line and the ones after it, up to "// #end", are
    ...                                 that add-on's
    // #end
    foo(bar);   // #part rctmod         at the end of a line: that one line is

A marker can name more than one part ("// #part rctmod,radical_gyms") when the code needs them all. strip() blanks the
marked lines, which is how Cobblemon's own scripts are made from the single pack's: blank rather than removed, so a line
number in the content log points at the same line in both. Regions do not nest.

    python tools/split/parts.py check <file>...        report the marked regions, fail on a malformed marker
    python tools/split/parts.py strip <in> <out>       write the file with every marked line blanked
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OPEN = re.compile(r"^\s*//\s*#part\s+([a-z0-9_,]+)\s*$")
TRAILING = re.compile(r"^\s*\S.*//\s*#part\s+([a-z0-9_,]+)\s*$")
END = re.compile(r"^\s*//\s*#end\s*$")


class MarkerError(Exception):
    pass


def load():
    """parts.json: {"vanilla": {...}, "parts": {id: {...}}}"""
    with open(os.path.join(HERE, "parts.json"), encoding="utf-8") as file:
        return json.load(file)


def part_ids():
    return set(load()["parts"])


def regions(text, known=None):
    """[(parts, first line, last line)], 1-based and inclusive, for every marked region and marked line."""
    found, opened = [], None
    for number, line in enumerate(text.split("\n"), 1):
        if opened:
            if END.match(line):
                found.append((opened[0], opened[1], number))
                opened = None
            elif OPEN.match(line) or TRAILING.match(line):
                raise MarkerError(f"line {number}: a marker inside the region opened at line {opened[1]}")
            continue
        if END.match(line):
            raise MarkerError(f"line {number}: #end with no region open")
        m = OPEN.match(line)
        if m:
            opened = (tuple(m.group(1).split(",")), number)
            continue
        m = TRAILING.match(line)
        if m:
            found.append((tuple(m.group(1).split(",")), number, number))
    if opened:
        raise MarkerError(f"line {opened[1]}: region never closed with // #end")
    if known is not None:
        for parts, first, _ in found:
            unknown = [p for p in parts if p not in known]
            if unknown:
                raise MarkerError(f"line {first}: unknown part {', '.join(unknown)}")
    return found


def strip(text, keep=()):
    """The text with the lines of every marked region blanked, except regions all of whose parts are in keep."""
    lines = text.split("\n")
    for parts, first, last in regions(text):
        if keep and all(p in keep for p in parts):
            continue
        for i in range(first - 1, last):
            lines[i] = ""
    return "\n".join(lines)


def main(argv):
    if len(argv) >= 2 and argv[0] == "check":
        known, bad = part_ids(), 0
        for path in argv[1:]:
            with open(path, encoding="utf-8") as file:
                text = file.read()
            try:
                found = regions(text, known)
            except MarkerError as e:
                print(f"{path}: {e}")
                bad += 1
                continue
            by_part = {}
            for parts, first, last in found:
                for p in parts:
                    lines, count = by_part.get(p, (0, 0))
                    by_part[p] = (lines + last - first + 1, count + 1)
            summary = ", ".join(f"{p} {n} lines in {c}" for p, (n, c) in sorted(by_part.items()))
            print(f"{path}: {len(found)} marked regions{': ' + summary if summary else ''}")
        return 1 if bad else 0
    if len(argv) == 3 and argv[0] == "strip":
        with open(argv[1], encoding="utf-8") as file:
            text = file.read()
        with open(argv[2], "w", encoding="utf-8", newline="\n") as file:
            file.write(strip(text))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
