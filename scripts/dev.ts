// `npm run dev`: the API and the web app in one terminal. When one stops, so does the other.
import { spawn } from "node:child_process";

const commands = [
  { cwd: "apps/api", args: ["--env-file-if-exists=.env", "--watch", "src/index.ts"] },
  { cwd: "apps/web", args: ["../../node_modules/vite/bin/vite.js"] },
];
const children = commands.map(({ cwd, args }) => spawn(process.execPath, args, { cwd, stdio: "inherit" }));
const stopAll = () => children.forEach((c) => c.kill());
for (const child of children) child.on("exit", stopAll);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stopAll);
