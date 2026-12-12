import { spawnSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const configPath = new URL("../wrangler.json", import.meta.url)
const config = JSON.parse(readFileSync(configPath, "utf8"))
const database = config.d1_databases.find(item => item.binding === "DB")
const wrangler = new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url)

function run(args, capture = false) {
  const result = spawnSync(process.execPath, [fileURLToPath(wrangler), ...args], {
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
    stdio: capture ? ["inherit", "pipe", "inherit"] : "inherit"
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Cloudflare command failed (${args.join(" ")}).`)
  return result.stdout
}

function findDatabase() {
  return JSON.parse(run(["d1", "list", "--json"], true)).find(item => item.name === database.database_name)
}

try {
  let remote = findDatabase()
  if (!remote) {
    if (process.argv.includes("--existing-only")) {
      throw new Error(`Existing D1 database "${database.database_name}" was not found in the configured account.`)
    }
    run(["d1", "create", database.database_name])
    remote = findDatabase()
  }
  if (!remote?.uuid) throw new Error("Could not find the Anything Co database.")
  if (database.database_id && database.database_id !== remote.uuid) {
    throw new Error("The signed-in Cloudflare account has a different Anything Co database. Check which account Wrangler is using.")
  }
  if (database.database_id !== remote.uuid) {
    database.database_id = remote.uuid
    writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n")
  }

  run(["d1", "migrations", "apply", "DB", "--remote"])
  run(["deploy"])
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
