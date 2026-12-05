// Loads .env into process.env, overriding values the terminal already has.
// VS Code can copy an older .env into a terminal when it opens ("python.terminal.useEnvFile"),
// and node --env-file never overrides existing variables, so later edits to .env would be ignored.
import fs from "node:fs";
import { parseEnv } from "node:util";

if (fs.existsSync(".env")) Object.assign(process.env, parseEnv(fs.readFileSync(".env", "utf8")));
