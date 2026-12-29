// World generation can place a marker before its chunk or its neighbours are
// readable. Charge every volume query, and move past failures before retrying.
import { system, world, BlockVolume } from "@minecraft/server";

export function watchBlocks(types, found, reach = 4, perPlayer = 2) {
    const scanned = new Set(), cursors = new Map(), offsets = [];
    for (let r = 0; r <= reach; r++) {
        for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) === r) offsets.push([dx, dz]);
        }
    }
    let first = 0;
    system.runInterval(() => {
        const players = world.getPlayers(), present = new Set(players.map(p => p.id));
        for (const id of cursors.keys()) if (!present.has(id)) cursors.delete(id);
        // Rotate the first player so a busy server serves everyone in turn.
        let remaining = 12;
        const tried = new Set();
        for (let n = 0; n < players.length && remaining; n++) {
            const player = players[(first + n) % players.length], dim = player.dimension;
            const cx = Math.floor(player.location.x / 16), cz = Math.floor(player.location.z / 16);
            const centre = `${dim.id}:${cx}:${cz}`;
            let cursor = cursors.get(player.id);
            if (cursor?.centre !== centre) {
                cursor = { centre, next: 0 };
                cursors.set(player.id, cursor);
            }
            let budget = perPlayer;
            for (let i = 0; i < offsets.length && budget && remaining; i++) {
                const [dx, dz] = offsets[cursor.next];
                cursor.next = (cursor.next + 1) % offsets.length;
                const key = `${dim.id}:${cx + dx}:${cz + dz}`;
                if (scanned.has(key) || tried.has(key)) continue;
                tried.add(key);
                budget--; remaining--;
                const x = (cx + dx) * 16, z = (cz + dz) * 16;
                try {
                    const volume = new BlockVolume({ x, y: dim.heightRange.min, z },
                        { x: x + 15, y: dim.heightRange.max - 1, z: z + 15 });
                    const filter = { includeTypes: types };
                    let done = true;
                    if (dim.containsBlock(volume, filter, false)) {
                        for (const at of dim.getBlocks(volume, filter, false).getBlockLocationIterator()) {
                            const block = dim.getBlock(at);
                            if (!block || found(block) === false) done = false;
                        }
                    }
                    if (done) {
                        scanned.add(key);
                        if (scanned.size > 4096) scanned.delete(scanned.values().next().value);
                    }
                } catch (e) { /* Unloaded chunks stay eligible for the next sweep. */ }
            }
        }
        first = players.length ? (first + 1) % players.length : 0;
    }, 20);
}
