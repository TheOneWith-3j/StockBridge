import { spawn } from "node:child_process";

const commands = {
  up: { executable: "docker", args: ["compose", "up", "--build", "-d"] },
  dev: {
    executable: "docker",
    args: [
      "compose",
      "-f",
      "docker-compose.yml",
      "-f",
      "docker-compose.dev.yml",
      "up",
      "--build",
      "-d",
    ],
  },
  "--prod": { executable: "docker", args: ["compose", "up", "--build", "-d"] },
  "--dev": {
    executable: "docker",
    args: [
      "compose",
      "-f",
      "docker-compose.yml",
      "-f",
      "docker-compose.dev.yml",
      "up",
      "--build",
      "-d",
    ],
  },
  down: { executable: "docker", args: ["compose", "down"] },
  status: { executable: "docker", args: ["compose", "ps"] },
  logs: { executable: "docker", args: ["compose", "logs", "-f"] },
  db: {
    executable: "docker",
    args: [
      "compose",
      "exec",
      "postgres",
      "psql",
      "-U",
      "postgres",
      "-d",
      "stockbridge_db",
    ],
  },
  seed: {
    executable: "docker",
    args: ["compose", "run", "--rm", "data-loader"],
  },
  test: { executable: "npm", args: ["run", "test"] },
  build: { executable: "npm", args: ["run", "build"] },
};

const command = process.argv[2] ?? "help";
const hostLinks = [
  ["Application", "http://localhost:5173/"],
  ["Primary registry", "http://localhost:4001/api/health"],
  ["Backup registry", "http://localhost:4002/api/health"],
  ["S1 health", "http://localhost:5001/health"],
  [
    "S1 historical API",
    "http://localhost:5001/api/historical?ticker=AAPL&startDate=2026-10-01&endDate=2026-11-10",
  ],
];
const dockerLinks = [
  ["Application", "http://client:80/"],
  ["Primary registry", "http://registry-primary:4001/api/health"],
  ["Backup registry", "http://registry-backup:4002/api/health"],
  ["S1 health", "http://s1-historical-lookup:5001/health"],
  [
    "S1 historical API",
    "http://s1-historical-lookup:5001/api/historical?ticker=AAPL&startDate=2026-10-01&endDate=2026-11-10",
  ],
  ["PostgreSQL", "postgres:5432"],
];
const dockerLinksForCommand =
  command === "dev" || command === "--dev"
    ? dockerLinks.map(([label, url]) => [
        label,
        url.replace("client:80", "client:5173"),
      ])
    : dockerLinks;

if (command === "help" || command === "--help" || command === "-h") {
  console.log("Usage: npm run platform -- <command>");
  console.log("");
  console.log("Commands:");
  console.log("  up       Build and start the Docker Compose stack");
  console.log("  dev      Build and start the stack with Vite HMR enabled");
  console.log("  --prod   Alias for up (production client image on localhost)");
  console.log("  --dev    Alias for dev (Vite HMR client on localhost)");
  console.log("  down     Stop and remove the Compose stack");
  console.log("  status   Show container status");
  console.log("  logs     Follow Compose logs");
  console.log("  db       Open a PostgreSQL shell");
  console.log("  seed     Run the one-shot database seed loader");
  console.log("  test     Run workspace tests");
  console.log("  build    Build all workspaces");
  process.exit(0);
}

const args = commands[command];
if (!args) {
  console.error(`Unknown platform command: ${command}`);
  console.error("Run `npm run platform -- help` for available commands.");
  process.exit(1);
}

const child = spawn(args.executable, args.args, {
  stdio: "inherit",
  shell: false,
});

child.once("error", (error) => {
  console.error(`Could not run ${args.executable}: ${error.message}`);
  process.exit(1);
});

child.once("exit", async (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }

  if (code === 0 && (command === "up" || command === "dev")) {
    await printLinks();
  }

  process.exit(code ?? 1);
});

async function printLinks() {
  console.log("\nStockBridge host links (browser/host terminal):");
  for (const [label, url] of hostLinks) {
    let response;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      try {
        response = await fetch(url);
        if (response.ok) break;
      } catch {
        // The one-shot loader and S1 start after the core services.
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }

    console.log(
      `  ${response?.ok ? "OK " : "-- "} ${label}: ${url}${response?.ok ? "" : " (not reachable)"}`,
    );
  }

  console.log(
    "\nStockBridge Docker links (container-to-container only; not browser URLs):",
  );
  for (const [label, url] of dockerLinksForCommand) {
    console.log(`  ${label}: ${url}`);
  }
}
