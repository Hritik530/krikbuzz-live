const { spawnSync } = require("node:child_process");

const target = process.argv[2];
const buildSteps = {
  api: [
    ["ci", "--include=dev"],
    ["run", "prisma:generate"],
    ["run", "build:shared"],
    ["run", "build:api"],
  ],
  web: [
    ["ci", "--include=dev"],
    ["run", "build:shared"],
    ["run", "build:web"],
  ],
};

if (!Object.hasOwn(buildSteps, target)) {
  console.error('Usage: node scripts/render-build.js "api" | "web"');
  process.exit(1);
}

for (const args of buildSteps[target]) {
  const result = spawnSync("npm", args, {
    shell: process.platform === "win32",
    stdio: "inherit",
  });

  if (result.error) {
    console.error(`Failed to run npm ${args.join(" ")}: ${result.error.message}`);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
