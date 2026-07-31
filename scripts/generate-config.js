const fs = require("fs");
const path = require("path");

// 로컬에서는 .env 로드, Vercel에서는 대시보드 환경변수 사용
const envPath = path.join(__dirname, "..", ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

const url = process.env.SUPABASE_URL || "https://YOUR_PROJECT_ID.supabase.co";
const key = process.env.SUPABASE_ANON_KEY || "YOUR_ANON_PUBLIC_KEY";

const out = `// 이 파일은 빌드 시 자동 생성됩니다. 직접 수정하지 마세요.
// 값은 .env 또는 Vercel Environment Variables에서 가져옵니다.

const SUPABASE_URL = ${JSON.stringify(url)};
const SUPABASE_ANON_KEY = ${JSON.stringify(key)};
`;

fs.writeFileSync(path.join(__dirname, "..", "supabase-config.js"), out, "utf8");
console.log("supabase-config.js generated");
