// temp.mjs: a run's temporary folders are deleted when it ends, a failed run's too, and no test makes one around it
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { check } from "../harness.mjs";

const here = dirname(fileURLToPath(import.meta.url)), helper = new URL("../temp.mjs", import.meta.url).href;
const run = (end) => spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { existsSync, mkdirSync, writeFileSync } from "node:fs";
    import { tempFolder } from ${JSON.stringify(helper)};
    const folders = [tempFolder("cobblemon-temp-test-"), tempFolder("cobblemon-temp-test-")];
    for (const f of folders) { mkdirSync(f + "/addons"); writeFileSync(f + "/addons/main.js", ""); }
    console.log(JSON.stringify(folders.map((f) => [f, existsSync(f + "/addons/main.js")])));
    ${end}`], { encoding: "utf-8" });
for (const [what, end, status] of [["passes", "process.exit(0)", 0], ["fails", "process.exit(1)", 1], ["throws", "throw new Error('stop')", 1]]) {
    const { stdout, stderr, status: got } = run(end);
    let folders = [];
    try { folders = JSON.parse(stdout); } catch (e) { /* reported below */ }
    check(`a run that ${what} leaves no temporary folder`, got === status && folders.length === 2 && folders.every(([f, made]) => made && !existsSync(f)), `${got} ${stdout} ${stderr}`);
}
const around = ["harness.mjs", ...readdirSync(here).filter((f) => f.endsWith(".mjs") && f !== "temp_folders.mjs").map((f) => `tests/${f}`)]
    .filter((f) => /mkdtemp|tmpdir/.test(readFileSync(join(here, "..", f), "utf-8")));
check("every test takes its temporary folder from temp.mjs", !around.length, around.join(", "));
