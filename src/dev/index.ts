// Public surface of the development-only features. `index.js` imports from
// here, so dev code stays isolated from the production entry point.
import { printLaunchBanner } from "./banner.ts";

export { printLaunchBanner };
