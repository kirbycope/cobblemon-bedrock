// A temporary folder that is deleted when this Node process ends, passed or failed. The tests load their modules from
// copies in such folders, which used to stay in the system's Temp folder after every run.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const folders = [];
process.on("exit", () => {
    for (const folder of folders) try { rmSync(folder, { recursive: true, force: true }); } catch (e) { console.error(`could not delete ${folder}: ${e.message}`); }
});
export function tempFolder(prefix) {
    folders.push(mkdtempSync(join(tmpdir(), prefix)));
    return folders.at(-1);
}
