import { sites, stage } from "./release.mjs";
import origins from "../deployment/origins.json" with { type: "json" };

console.log("Release directory", stage(sites.map(name => origins[name])));
