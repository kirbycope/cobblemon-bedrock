// Ground fit (src/shared/ground_fit.js, in the gyms' and Alpha Project's packs): a building's turn found from its two
// fit markers, the markers put back from the plinth over them, and the ground raised under it and cut back round it
import { addonMod, check } from "../harness.mjs";

const G = await addonMod("radical_gyms", "ground_fit.js");

// a world of blocks by "x,y,z", air where none is set
function fakeDim(ground) {
    const blocks = new Map();
    const id = (x, y, z) => blocks.get(`${x},${y},${z}`) ?? "minecraft:air";
    const block = (x, y, z) => ({
        get typeId() { return id(x, y, z); }, get isAir() { return id(x, y, z) === "minecraft:air"; }, get isLiquid() { return id(x, y, z) === "minecraft:water"; },
        location: { x, y, z }, below: () => block(x, y - 1, z), dimension: dim,
        get permutation() { const t = id(x, y, z), s = states.get(`${x},${y},${z}`) ?? {}; return { type: t, getState: (k) => s[k] }; },
        setPermutation(p) { blocks.set(`${x},${y},${z}`, p.type); states.delete(`${x},${y},${z}`); },
        setType(type) { blocks.set(`${x},${y},${z}`, type); },
    });
    const states = new Map();
    const dim = {
        id: "minecraft:overworld", blocks,
        set(x, y, z, type, s) { blocks.set(`${x},${y},${z}`, type); if (s) states.set(`${x},${y},${z}`, s); },
        getBlock: ({ x, y, z }) => block(x, y, z),
        setBlockType: ({ x, y, z }, type) => blocks.set(`${x},${y},${z}`, type),
        getTopmostBlock: ({ x, z }) => { for (let y = 200; y > -64; y--) if (id(x, y, z) !== "minecraft:air") return block(x, y, z); return undefined; },
        fillBlocks(volume, type, options) {
            const only = options?.blockFilter?.includeTypes;
            for (let x = volume.from.x; x <= volume.to.x; x++) for (let y = volume.from.y; y <= volume.to.y; y++) for (let z = volume.from.z; z <= volume.to.z; z++) {
                if (only && !only.includes(id(x, y, z))) continue;
                if (type === "minecraft:air") blocks.delete(`${x},${y},${z}`); else blocks.set(`${x},${y},${z}`, type);
            }
        },
    };
    for (const [x, z, h] of ground) { for (let y = 0; y < h; y++) dim.set(x, y, z, "minecraft:stone"); dim.set(x, h, z, "minecraft:grass_block"); }
    return dim;
}
const top = (dim, x, z) => dim.getTopmostBlock({ x, z })?.location.y;

// a 5 by 4 building, its markers at template (0, 0) and (4, 3) of a plinth 2 deep: found whichever way it was turned
const site = { size: [5, 6, 4], p: [0, 0, 0], q: [4, 0, 3], plinth: 2 };
const turns = [[4, 3], [-3, 4], [-4, -3], [3, -4]];
const boxes = turns.map(([dx, dz]) => {
    const dim = fakeDim([]);
    for (const [x, z, corner] of [[100, 100, 0], [100 + dx, 100 + dz, 1]]) {
        dim.set(x, 60, z, "cobblemon:gym_fit", { "cobblemon:corner": corner, "cobblemon:site": 0 });
        dim.set(x, 61, z, "minecraft:stone_bricks");
    }
    const fit = G.fitSite(dim.getBlock({ x: 100, y: 60, z: 100 }), [site]);
    return { fit, back: dim.getBlock({ x: 100, y: 60, z: 100 }).typeId === "minecraft:stone_bricks" && dim.getBlock({ x: 100 + dx, y: 60, z: 100 + dz }).typeId === "minecraft:stone_bricks", dx, dz };
});
check("a gym's footprint is found from its markers whichever way it was turned",
    boxes.every(({ fit, dx, dz }) => fit && fit.box.x1 - fit.box.x0 + 1 === (Math.abs(dx) === 4 ? 5 : 4) && fit.box.z1 - fit.box.z0 + 1 === (Math.abs(dz) === 3 ? 4 : 5)
        && [100, 100 + dx].every((x) => x >= fit.box.x0 && x <= fit.box.x1) && [100, 100 + dz].every((z) => z >= fit.box.z0 && z <= fit.box.z1)),
    JSON.stringify(boxes.map((b) => b.fit?.box)));
check("its floor is the plinth's depth over the markers and its top the template's", boxes.every(({ fit }) => fit.base === 60 && fit.floorY === 62 && fit.top === 65));
check("and both markers are put back to the plinth block over them", boxes.every((b) => b.back));
{
    const dim = fakeDim([]);
    dim.set(100, 60, 100, "cobblemon:gym_fit", { "cobblemon:corner": 0, "cobblemon:site": 0 });
    dim.set(100, 61, 100, "minecraft:stone_bricks");
    check("a marker with no partner (a building cut short) is put back alone", G.fitSite(dim.getBlock({ x: 100, y: 60, z: 100 }), [site]) === null
        && dim.getBlock({ x: 100, y: 60, z: 100 }).typeId === "minecraft:stone_bricks");
}

// a building on the edge of a drop with a hill behind it: the ground at 50 to the west, 80 to the east
const box = { x0: 0, x1: 4, z0: 0, z1: 3 }, floorY = 62, base = 60;
const columns = [];
for (let x = box.x0 - 10; x <= box.x1 + 10; x++) for (let z = box.z0 - 10; z <= box.z1 + 10; z++) columns.push([x, z, x < 2 ? 50 : x > 6 ? 80 : 61]);
const dim = fakeDim(columns);
for (let x = box.x0; x <= box.x1; x++) for (let z = box.z0; z <= box.z1; z++) for (let y = base; y <= floorY + 3; y++) dim.set(x, y, z, "minecraft:stone_bricks");
for (const _ of G.fitGround(dim, box, base, floorY, floorY + 3));
check("the ground is raised under the building to its plinth", dim.getBlock({ x: 0, y: base - 1, z: 1 }).typeId === "minecraft:dirt"
    && dim.getBlock({ x: 0, y: floorY - 1 - G.FIT_BEARD + 2, z: 1 }).typeId === "minecraft:dirt", dim.getBlock({ x: 0, y: base - 1, z: 1 }).typeId);
check("and falls a block a block out on the low side", top(dim, -2, 1) === floorY - 1 - 2 && top(dim, -5, 1) === floorY - 1 - 5, `${top(dim, -2, 1)} ${top(dim, -5, 1)}`);
check("the hill is cut back to rise a block a block out from the floor", top(dim, 7, 1) === floorY - 1 + 3 && top(dim, 12, 1) === floorY - 1 + 8, `${top(dim, 7, 1)} ${top(dim, 12, 1)}`);
check("raised and cut ground keeps the grass it had on top, dirt under it", dim.getBlock({ x: -2, y: floorY - 3, z: 1 }).typeId === "minecraft:grass_block"
    && dim.getBlock({ x: -2, y: floorY - 4, z: 1 }).typeId === "minecraft:dirt" && dim.getBlock({ x: 7, y: floorY + 2, z: 1 }).typeId === "minecraft:grass_block");
check("past the skirt the ground is left as it was", top(dim, 14, 1) === 80 && top(dim, -10, 1) === 50, `${top(dim, 14, 1)} ${top(dim, -10, 1)}`);
check("the building's own blocks are not touched", dim.getBlock({ x: 2, y: floorY + 3, z: 2 }).typeId === "minecraft:stone_bricks"
    && dim.getBlock({ x: 2, y: base, z: 2 }).typeId === "minecraft:stone_bricks");
