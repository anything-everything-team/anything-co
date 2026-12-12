import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { spawnSync } from "node:child_process"

const root = join(import.meta.dirname, "..")
const wrangler = join(root, "linkdesk/node_modules/wrangler/bin/wrangler.js")
const sites = new Map()
for (const dir of readdirSync(root, { withFileTypes: true })) {
  const path = join(root, dir.name, "wrangler.json")
  if (dir.isDirectory() && existsSync(path)) sites.set(dir.name, JSON.parse(readFileSync(path, "utf8")))
}

function fail(message) {
  console.error(message)
  process.exit(1)
}

const [action, name, port, ...extra] = process.argv.slice(2)
if (action === "list") {
  for (const [folder, config] of sites) console.log(folder.padEnd(19), config.name, config.d1_databases ? "(D1)" : "")
  process.exit(0)
}
const config = sites.get(name)
if (!config || !["dev", "dry-run"].includes(action) || extra.length ||
    (port !== undefined && (action !== "dev" || !/^\d+$/.test(port) || port < 1 || port > 65535))) {
  fail("Use node scripts/site.mjs list | dev <folder> [port] | dry-run <folder>")
}
if (!existsSync(wrangler)) fail("First run npm ci --prefix linkdesk")
const cwd = join(root, name)
if (name === "anything-co" && !existsSync(join(cwd, "node_modules/jose"))) fail("First run npm ci --prefix anything-co")

function run(...args) {
  const { error, status, signal } = spawnSync(process.execPath, [wrangler, ...args], {
    cwd, stdio: "inherit", env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  })
  if (error) throw error
  if (status !== 0) process.exit(status ?? (signal === "SIGINT" ? 130 : 1))
}

if (action === "dry-run") {
  run("deploy", "--dry-run", "--outdir", ".wrangler/build")
} else {
  const state = ".wrangler/site-local"
  for (const { binding } of config.d1_databases ?? []) {
    run("d1", "migrations", "apply", binding, "--local", "--persist-to", state, "--force")
  }
  const options = []
  if (config.ai) {
    // Workers AI can call a billable service even with --local. Use an unbound local copy.
    const file = join(cwd, state, "wrangler.json")
    mkdirSync(join(cwd, state), {recursive:true})
    delete config.ai
    config.main = join(cwd, config.main)
    config.assets.directory = join(cwd, config.assets.directory)
    writeFileSync(file, JSON.stringify(config))
    options.push("--config", file)
    console.log("Workers AI is disabled for this local preview.")
  }
  run("dev", "--local", "--ip", "127.0.0.1", "--port", port ?? "3000", "--persist-to", state, ...options)
}
