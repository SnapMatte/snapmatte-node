// SnapMatte CLI: `snapmatte removebg` for a one-off cutout and
// `snapmatte migrate` to move an existing remove.bg codebase over.
import { readFile, writeFile, readdir, stat } from "node:fs/promises";
import { join, extname, resolve } from "node:path";
import { SnapMatte } from "./client.js";
import type { Model } from "./types.js";

const VERSION = "0.1.0";
const HELP = `snapmatte ${VERSION}

Usage:
  snapmatte removebg <input> [options]   Remove the background from one image
  snapmatte migrate [path]               Move a remove.bg codebase to SnapMatte
  snapmatte --help                       Show this help

removebg options:
  -o, --out <file>     Output path (default: <input>-nobg.png)
  -m, --model <name>   fast | standard | portrait | product | premium | high-res
  -k, --key <key>      API key (or set SNAPMATTE_API_KEY)

migrate options:
  --write              Apply the changes in place (default: dry run)

Examples:
  snapmatte removebg photo.jpg -o out.png -m premium
  snapmatte migrate ./src --write
`;

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h") {
    process.stdout.write(HELP);
    return 0;
  }
  if (command === "--version" || command === "-v") {
    process.stdout.write(VERSION + "\n");
    return 0;
  }
  if (command === "removebg") return removebg(rest);
  if (command === "migrate") return migrate(rest);
  process.stderr.write(`Unknown command: ${command}\n\n${HELP}`);
  return 1;
}

function getFlag(args: string[], names: string[]): string | undefined {
  for (const name of names) {
    const i = args.indexOf(name);
    if (i !== -1 && i + 1 < args.length) return args[i + 1];
  }
  return undefined;
}

async function removebg(args: string[]): Promise<number> {
  const input = args.find((a) => !a.startsWith("-"));
  if (!input) {
    process.stderr.write("removebg needs an input image.\n");
    return 1;
  }
  const out = getFlag(args, ["-o", "--out"]) ?? defaultOut(input);
  const model = getFlag(args, ["-m", "--model"]) as Model | undefined;
  const key = getFlag(args, ["-k", "--key"]);

  let client: SnapMatte;
  try {
    client = new SnapMatte(key ? { apiKey: key } : {});
  } catch (err) {
    process.stderr.write(`${(err as Error).message}\n`);
    return 1;
  }

  try {
    const image = new Uint8Array(await readFile(input));
    const result = await client.removeBackground({ image, model });
    await writeFile(out, result.image);
    const credits =
      result.creditsCharged != null ? ` (${result.creditsCharged} credit${result.creditsCharged === 1 ? "" : "s"})` : "";
    process.stdout.write(`Wrote ${out}${credits}\n`);
    return 0;
  } catch (err) {
    process.stderr.write(`Failed: ${(err as Error).message}\n`);
    return 1;
  }
}

function defaultOut(input: string): string {
  const ext = extname(input);
  return input.slice(0, input.length - ext.length) + "-nobg.png";
}

// --- migrate ---------------------------------------------------------------

const CODE_EXT = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
  ".py", ".rb", ".php", ".go", ".rs", ".java", ".sh",
  ".json", ".env", ".txt", ".md", ".yml", ".yaml",
]);
const SKIP_DIR = new Set(["node_modules", ".git", "dist", "build", ".next", "vendor"]);

// Only the host changes. /v1.0/removebg keeps working on SnapMatte.
const REPLACEMENT = { from: "api.remove.bg", to: "api.snapmatte.com" };

async function migrate(args: string[]): Promise<number> {
  const write = args.includes("--write");
  const root = resolve(args.find((a) => !a.startsWith("-")) ?? ".");

  const files = await walk(root);
  let hitFiles = 0;
  let hitLines = 0;

  for (const file of files) {
    let content: string;
    try {
      content = await readFile(file, "utf8");
    } catch {
      continue;
    }
    if (!content.includes(REPLACEMENT.from)) continue;

    hitFiles++;
    const lines = content.split("\n");
    process.stdout.write(`\n${file}\n`);
    lines.forEach((line, i) => {
      if (line.includes(REPLACEMENT.from)) {
        hitLines++;
        const next = line.replaceAll(REPLACEMENT.from, REPLACEMENT.to);
        process.stdout.write(`  ${i + 1}  - ${line.trim()}\n`);
        process.stdout.write(`      + ${next.trim()}\n`);
      }
    });

    if (write) {
      await writeFile(file, content.replaceAll(REPLACEMENT.from, REPLACEMENT.to));
    }
  }

  process.stdout.write("\n");
  if (hitFiles === 0) {
    process.stdout.write("No remove.bg references found. Nothing to change.\n");
    return 0;
  }
  const where = `${hitLines} line${hitLines === 1 ? "" : "s"} in ${hitFiles} file${hitFiles === 1 ? "" : "s"}`;
  if (write) {
    process.stdout.write(`Updated ${where}. Next: swap your remove.bg key for a SnapMatte key.\n`);
  } else {
    process.stdout.write(`Found ${where}. Re-run with --write to apply, then swap your key.\n`);
  }
  return 0;
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    // A file was passed instead of a directory.
    try {
      if ((await stat(dir)).isFile()) return [dir];
    } catch {
      /* ignore */
    }
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIR.has(entry.name) && !entry.name.startsWith(".")) {
        out.push(...(await walk(full)));
      }
    } else if (CODE_EXT.has(extname(entry.name)) || entry.name.startsWith(".env")) {
      out.push(full);
    }
  }
  return out;
}

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((err) => {
    process.stderr.write(`${(err as Error).message}\n`);
    process.exit(1);
  });
