const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

const bundledNode = path.join(__dirname, ".node20", "node-v20.19.6-win-x64", "node.exe");
const nodeExecutable = process.platform === "win32" && fs.existsSync(bundledNode)
  ? bundledNode
  : process.execPath;
const args = process.argv.includes("--watch")
  ? ["--watch", path.join(__dirname, "server.js")]
  : [path.join(__dirname, "server.js")];
const child = spawn(nodeExecutable, args, { cwd: __dirname, stdio: "inherit" });
child.on("exit", (code) => process.exitCode = code || 0);
