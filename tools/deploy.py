"""Point the local Bedrock Dedicated Server's world at the current packs and restart it.

    python tools/deploy.py                 compose Cobblemon EX (tools/split/compose_ex.py), point the world at it, restart BDS
    python tools/deploy.py --no-compose    the same with the build/ex already there
    python tools/deploy.py --vanilla       point the world at the committed packs instead: Cobblemon Vanilla and every
                                           extracted add-on's own packs (tools/split/parts.json); refused for a world
                                           that plays EX, whose data stays under EX's UUIDs (set BDS_WORLD)
    python tools/deploy.py --server-chunks  let BDS generate distant terrain for phones and other clients
    python tools/deploy.py --allow-client-chunks
                                           allow clients to generate visual chunks again
    python tools/deploy.py --no-restart    only point the world and sync its pack lists
    EX_DIR=build/rel-2.0.7/ex python tools/deploy.py --no-compose
                                           EX from another folder laid out as build/ex (a release's archive unpacked),
                                           to measure one build against another on the same world

The packs reach the world through junctions in its behavior_packs and resource_packs folders, so their files are
already there; this sets where each junction leads and writes world_behavior_packs.json and world_resource_packs.json
to the version in each manifest, which port.py bumps on every run. The client caches the pack the server sent it by
version, so a stale entry means the client keeps rendering last time's pack. Junctions this world no longer uses are
unlinked (the link only).
"""
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import subprocess
import sys
import time

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BDS = os.environ.get("BDS", r"C:\GitHub\bedrock-server")
WORLD = os.path.join(BDS, "worlds", os.environ.get("BDS_WORLD", "cobblemon"))
BRIDGE_PACK = "fa013817-66f2-4a5f-a724-1347f912bd40"


def chunk_setting(arguments):
    server = "--server-chunks" in arguments
    client = "--allow-client-chunks" in arguments
    if server and client:
        sys.exit("Choose either --server-chunks or --allow-client-chunks.")
    if server or client:
        return client
    return None


def configure_chunks(properties, allow_client):
    """Change only the BDS visual chunk option when explicitly requested."""
    if allow_client is None:
        return
    path = Path(properties).resolve(strict=True)
    data = path.read_bytes()
    setting = rb"(?m)^([ \t]*client-side-chunk-generation-enabled[ \t]*=[ \t]*)(true|false)(?=[ \t]*(?:#.*)?\r?$)"
    value = b"true" if allow_client else b"false"
    updated, count = re.subn(setting, lambda m: m[1] + value, data)
    if count != 1:
        sys.exit(f"Expected one client-side-chunk-generation-enabled setting in {path}, found {count}.")
    if updated != data:
        with tempfile.TemporaryDirectory(dir=path.parent) as temp:
            staged = Path(temp) / "server.properties"
            staged.write_bytes(updated)
            staged.chmod(path.stat().st_mode)
            staged.replace(path)
    print(f"{path}: client-side-chunk-generation-enabled={value.decode()}")


def manifest(path):
    with open(os.path.join(path, "manifest.json"), encoding="utf-8") as file:
        header = json.load(file)["header"]
    return {"pack_id": header["uuid"], "version": header["version"]}


def packs(vanilla):
    """{name: (behavior pack folder, resource pack folder)}, the add-ons ahead of Cobblemon, since the resource pack listed
    first wins a collision."""
    if not vanilla:
        ex = os.environ.get("EX_DIR", os.path.join(REPO, "build", "ex"))
        return {"cobblemon": tuple(os.path.join(ex, f"development_{k}_packs", "cobblemon") for k in ("behavior", "resource"))}
    with open(os.path.join(REPO, "tools", "split", "parts.json"), encoding="utf-8") as file:
        parts = json.load(file)["parts"]
    names = [pid for pid, part in parts.items() if part.get("extracted")] + ["cobblemon"]
    return {name: tuple(os.path.join(REPO, f"development_{k}_packs", name) for k in ("behavior", "resource")) for name in names}


def is_junction(path):
    return os.path.exists(path) and bool(os.lstat(path).st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT)


def link(path, target):
    if is_junction(path):
        if os.path.normcase(os.readlink(path).removeprefix("\\\\?\\")) == os.path.normcase(target): return
        os.rmdir(path)   # the link only
    elif os.path.exists(path):
        sys.exit(f"{path} is a folder, not a junction; move it aside first")
    subprocess.run(["cmd", "/c", "mklink", "/J", path, target], check=True, capture_output=True)


def point(chosen):
    """Every junction this repository's packs left in the world that the chosen set does not use is unlinked."""
    for i, kind in enumerate(("behavior", "resource")):
        folder = os.path.join(WORLD, f"{kind}_packs")
        for name in os.listdir(folder):
            path = os.path.join(folder, name)
            if name not in chosen and is_junction(path) and os.path.normcase(REPO) in os.path.normcase(os.readlink(path)):
                os.rmdir(path)
        for name, dirs in chosen.items():
            if not os.path.isdir(dirs[i]): sys.exit(f"no {dirs[i]}: build it first")
            link(os.path.join(folder, name), dirs[i])


def sync(chosen):
    point(chosen)
    behavior = [manifest(dirs[0]) for dirs in chosen.values()]
    world_bp = os.path.join(WORLD, "world_behavior_packs.json")
    if os.path.exists(world_bp):
        with open(world_bp, encoding="utf-8") as file:
            behavior += [p for p in json.load(file) if p["pack_id"] == BRIDGE_PACK]
    resource = [manifest(dirs[1]) for dirs in chosen.values()]
    with open(world_bp, "w", encoding="utf-8") as file: file.write(json.dumps(behavior, indent=2))
    with open(os.path.join(WORLD, "world_resource_packs.json"), "w", encoding="utf-8") as file: file.write(json.dumps(resource, indent=2))
    print("world packs:", behavior, resource)


def running():
    out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq bedrock_server.exe"], capture_output=True, text=True).stdout
    return "bedrock_server.exe" in out


def stop():
    """`stop` through tools/bds_host.py, so the world is saved, waiting up to 30 seconds; taskkill only for a server
    started some other way, or one that does not stop."""
    if running():
        with open(os.path.join(BDS, "bds.cmd"), "a", encoding="utf-8") as file: file.write("stop" + chr(10))
        for _ in range(60):
            time.sleep(0.5)
            if not running(): print("server stopped and saved"); break
        else:
            print("server did not stop; killing it (unsaved changes are lost)")
            subprocess.run(["taskkill", "/IM", "bedrock_server.exe", "/F"], capture_output=True)
    if os.path.exists(os.path.join(BDS, "bds.cmd")): os.remove(os.path.join(BDS, "bds.cmd"))
    time.sleep(2)


def restart():
    stop()
    # through the host, in its own console, so the server outlives this script and the shell that ran it
    subprocess.Popen([sys.executable, os.path.join(REPO, "tools", "bds_host.py")], cwd=BDS, creationflags=subprocess.CREATE_NEW_CONSOLE)
    time.sleep(3)
    for _ in range(60):
        time.sleep(2)
        with open(os.path.join(BDS, "bds.out.log"), encoding="utf-8", errors="replace") as file: text = file.read()
        if "Server started" in text: break
    errors = [line for line in text.splitlines() if "[error]" in line or "ERROR" in line]
    print("server started" if "Server started" in text else "server did not report start", f"({len(errors)} error lines)")
    for line in errors[:10]: print("  ", line[:200])


if __name__ == "__main__":
    allow_client = chunk_setting(sys.argv[1:])
    vanilla = "--vanilla" in sys.argv
    world_bp = os.path.join(WORLD, "world_behavior_packs.json")
    if vanilla and os.path.exists(world_bp):
        with open(os.path.join(REPO, "tools", "split", "parts.json"), encoding="utf-8") as file:
            ex_uuid = json.load(file)["ex"]["uuids"]["behavior_header"]
        with open(world_bp, encoding="utf-8") as file:
            if any(p["pack_id"] == ex_uuid for p in json.load(file)):
                sys.exit(f"{WORLD} plays Cobblemon EX; Vanilla's packs have other UUIDs, so its data would not follow. "
                         "Use another world (BDS_WORLD) for Vanilla.")
    if not vanilla and "--no-compose" not in sys.argv:
        subprocess.run([sys.executable, os.path.join(REPO, "tools", "split", "compose_ex.py")], check=True)
    sync(packs(vanilla))
    configure_chunks(os.path.join(BDS, "server.properties"), allow_client)
    if "--no-restart" not in sys.argv: restart()
