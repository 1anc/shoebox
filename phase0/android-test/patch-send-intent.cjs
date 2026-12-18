// send-intent 8.0.6 still asks for an old ProGuard file that the Android build tools used by
// Capacitor 9 reject. Phase 0 finding: the plugin lags Capacitor 9. This one-line fix is applied
// after install; the real app should check for a plugin update or carry its own small share code.
const fs = require("node:fs");
const f = require.resolve("@mindlib-capacitor/send-intent/android/build.gradle");
const s = fs.readFileSync(f, "utf8");
fs.writeFileSync(
  f,
  s.replace(
    "getDefaultProguardFile('proguard-android.txt')",
    "getDefaultProguardFile('proguard-android-optimize.txt')",
  ),
);
