// Java's dice, shared by the add-ons that work out where a building of a world stands from the world's seed: Legendary
// Monuments places its buildings on these spots itself, and Mega Showdown fills in the Megaroids of land that was there
// before them. port.py copies this into each pack whose scripts import it.
//
// Bedrock's own data-driven structures (worldgen/structures, random_spread) go by the same sums: 59 spots of 59 /locate
// gave, over three seeds, are spotOf's, and so are the turns their pieces have (December 2026, 1.26.71).
const MASK = (1n << 48n) - 1n, MULT = 0x5DEECE66Dn;
// java.util.Random, as LegacyRandomSource has it
export class LegacyRandom {
    constructor(seed) { this.seed = (BigInt.asUintN(64, seed) ^ MULT) & MASK; }
    next(bits) { this.seed = (this.seed * MULT + 11n) & MASK; return Number(BigInt.asIntN(32, this.seed >> BigInt(48 - bits))); }
    nextInt(bound) {
        if ((bound & -bound) === bound) return Number((BigInt(bound) * BigInt(this.next(31))) >> 31n);
        for (;;) { const bits = this.next(31), value = bits % bound; if (bits - value + (bound - 1) <= 0x7fffffff) return value; }
    }
    nextLong() { const high = BigInt(this.next(32)); return BigInt.asIntN(64, (high << 32n) + BigInt(this.next(32))); }
}
// the one chunk of a cell of the grid a set's building may stand in (RandomSpreadStructurePlacement.getPotentialStructureChunk)
export function spotOf(seed, site, cellX, cellZ) {
    const random = new LegacyRandom(BigInt(cellX) * 341873128712n + BigInt(cellZ) * 132897987541n + seed + BigInt(site.salt));
    const room = site.spacing - site.separation;
    const roll = () => (site.triangular ? Math.floor((random.nextInt(room) + random.nextInt(room)) / 2) : random.nextInt(room));
    const x = roll(), z = roll();
    return { x: cellX * site.spacing + x, z: cellZ * site.spacing + z, random };
}
// the dice a structure that starts in a chunk is made with (WorldgenRandom.setLargeFeatureSeed): its height, then its turn
export function structureRandom(seed, chunkX, chunkZ) {
    const random = new LegacyRandom(seed), a = random.nextLong(), b = random.nextLong();
    return new LegacyRandom((BigInt(chunkX) * a) ^ (BigInt(chunkZ) * b) ^ seed);
}
