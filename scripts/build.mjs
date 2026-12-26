import { mkdir, cp } from "node:fs/promises";
await mkdir("dist", { recursive: true });
await cp("public", "dist", { recursive: true });
console.log("Agregator 0.1.0: static assets built into dist/.");
