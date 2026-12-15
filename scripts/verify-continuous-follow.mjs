import {spawnSync} from 'node:child_process';
import path from 'node:path';
// The continuous mode now moves paper in pixels; the route E2E covers its real UI.
const result=spawnSync(process.execPath,[path.resolve('node_modules/@playwright/test/cli.js'),'test','tests/e2e/scroll-route.spec.ts'],{stdio:'inherit',env:{...process.env,PLAYWRIGHT_BROWSERS_PATH:path.resolve('.cache/ms-playwright')}});
process.exitCode=result.status??1;
