import {defineConfig} from '@playwright/test';
import path from 'node:path';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
export default defineConfig({
  testDir:'tests/e2e',workers:1,timeout:60000,
  outputDir:'artifacts/e2e-results',reporter:[['list'],['html',{outputFolder:'artifacts/e2e-report',open:'never'}]],
  use:{baseURL:'http://127.0.0.1:5173',headless:true,viewport:{width:1440,height:1000},launchOptions:{args:['--mute-audio']},trace:'retain-on-failure'},
  webServer:{command:'npm run dev',url:'http://127.0.0.1:5173/verification.html',reuseExistingServer:true,timeout:30000},
});
