// Trainer Battle's AI (BattleAIFactory: "random", else Generation5AI), as the actor of the battles it starts: it answers
// the core's battle.choose and battle.next with what the mod's AI would pick, from the view the core gives (api/REFERENCE.md,
// "Battles"). The type chart is the core's (type.chart), asked once.
const ABSORB = { water: ["stormdrain", "waterabsorb", "dryskin"], electric: ["voltabsorb", "lightningrod", "motordrive"],
                 ground: ["levitate", "eartheater"], fire: ["wellbakedbody", "flashfire"], grass: ["sapsipper"] };

let chart = {};
export function useChart(c) { chart = c ?? {}; }
// one attacking type against a defender's types
export function effectiveness(type, defTypes) {
    return (defTypes ?? []).reduce((m, d) => m * (chart[type]?.[d] ?? 1), 1);
}
// Generation5AI's effectiveness: an absorbing ability takes it to 0, and Wonder Guard lets only a type that is super
// effective against each of the defender's types through
export function gen5Effectiveness(type, defTypes, ability) {
    if (ABSORB[type]?.includes(ability)) return 0;
    if (ability === "wonderguard" && (defTypes ?? []).some((d) => (chart[type]?.[d] ?? 1) !== 2)) return 0;
    return effectiveness(type, defTypes);
}
const pick = (list, roll = Math.random) => list[Math.floor(roll() * list.length)];

// a move for the Pokemon choosing: the random AI any usable one; Generation5AI any that would knock an opponent out, at
// random among them, else the most damaging (the core's estimate, Gen V's formula, times the 0.85 to 1 roll). Neither
// switches by choice nor uses an item. null leaves the choice to the core (Struggle when nothing is usable)
export function choose(view, ai = "gen5", roll = Math.random) {
    const usable = (view.self?.moves ?? []).filter((m) => m.usable);
    if (!usable.length) return null;
    const opponents = (view.opponents ?? []).filter((o) => o.hp > 0);
    if (ai === "random" || !opponents.length) {
        const m = pick(usable, roll), o = opponents.length ? pick(opponents, roll) : null;
        return o && view.format !== "singles" ? { move: m.id, target: o.slot } : { move: m.id };
    }
    const scored = [];
    for (const m of usable) {
        for (const o of opponents) {
            const est = (m.against ?? []).find((a) => a.key === o.key);
            const base = m.category === "Status" || !m.power ? 0 : est?.damage ?? 0;
            const type = (est?.effectiveness ?? 1) === 0 ? 0 : gen5Effectiveness(m.type, o.types, o.ability) / Math.max(1e-9, effectiveness(m.type, o.types));
            scored.push({ m, o, dmg: base * (Number.isFinite(type) ? type : 0) * (roll() * 0.15 + 0.85) });
        }
    }
    const killing = scored.filter((s) => s.dmg > 0 && s.dmg >= s.o.hp);
    const best = killing.length ? pick(killing, roll) : scored.reduce((b, s) => (s.dmg > b.dmg ? s : b));
    return view.format === "singles" ? { move: best.m.id } : { move: best.m.id, target: best.o.slot };
}

// a forced switch: the random AI any of the choices; otherwise the one whose strongest move hits the first opponent
// hardest by power and type alone
export function next(view, ai = "gen5", roll = Math.random) {
    const choices = view.choices ?? [];
    if (!choices.length) return null;
    const bench = new Map((view.bench ?? []).map((b) => [b.index, b]));
    const opp = (view.opponents ?? [])[0];
    if (ai === "random" || !opp) return { switch: pick(choices, roll) };
    const score = (i) => Math.max(0, ...(bench.get(i)?.moves ?? []).map((m) => (m.power ?? 0) * effectiveness(m.type, opp.types)));
    return { switch: choices.reduce((b, c) => (score(c) > score(b) ? c : b)) };
}
