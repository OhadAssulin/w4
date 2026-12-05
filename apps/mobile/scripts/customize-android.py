#!/usr/bin/env python3
"""Applies W4's changes to the Capacitor Android project (safe to re-run).

  python3 scripts/customize-android.py     (from apps/mobile, after `npx cap add android`)

- native/android/java (MainActivity, the WebTabs and Notify plugins) is a source
  folder of the app module, so there's one copy of W4's Java; the generated
  MainActivity goes
- native/android/res is copied in: the notification icon, the adaptive launcher
  icon (and PNGs for older Androids, from apps/desktop/build/icon-ios.png), the
  network security config
- AndroidManifest.xml: permissions (notifications, camera, microphone), w4://
  links, the Reply receiver, no backup (keys stay on the device), local http
- the launch screen: W4's colours and icon instead of Capacitor's
"""
import re, shutil, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "android/app"
MAIN = APP / "src/main"
RES = MAIN / "res"
NATIVE = ROOT / "native/android"
ICON = ROOT.parent / "desktop/build/icon-ios.png"
ANDROID = "http://schemas.android.com/apk/res/android"


def gradle() -> None:
    p = APP / "build.gradle"
    s = p.read_text()
    if "native/android/java" not in s:
        s = s.replace("android {\n", "android {\n    // W4's own Java (apps/mobile/native/android/java).\n    sourceSets { main { java.srcDirs += ['../../native/android/java'] } }\n", 1)
    if "androidx.webkit:webkit" not in s:
        s = s.replace(
            "    implementation project(':capacitor-android')\n",
            "    implementation project(':capacitor-android')\n"
            "    implementation \"androidx.webkit:webkit:$androidxWebkitVersion\"\n"
            "    implementation \"androidx.core:core:$androidxCoreVersion\"\n",
            1,
        )
    p.write_text(s)
    generated = MAIN / "java/ai/w4/app/MainActivity.java"
    if generated.exists():
        generated.unlink()
        print("removed the generated MainActivity (W4's is in native/android)")


def resources() -> None:
    shutil.copytree(NATIVE / "res", RES, dirs_exist_ok=True)
    # Capacitor's artwork (launcher layers, launch screen), replaced by W4's.
    for pattern in ("mipmap-*/ic_launcher_foreground.png", "drawable*/splash.png", "drawable-v24/ic_launcher_foreground.xml", "drawable/ic_launcher_background.xml"):
        for f in RES.glob(pattern):
            f.unlink()
    sizes = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    if ICON.exists():
        for density, px in sizes.items():
            for name in ("ic_launcher.png", "ic_launcher_round.png"):
                out = RES / f"mipmap-{density}" / name
                subprocess.run(["sips", "-z", str(px), str(px), str(ICON), "--out", str(out)], check=True, capture_output=True)


def manifest() -> None:
    p = MAIN / "AndroidManifest.xml"
    s = p.read_text()

    def app_attr(name: str, value: str) -> None:
        nonlocal s
        if f'android:{name}="' in s.split("<activity", 1)[0]:
            s = re.sub(rf'(<application[^>]*?)android:{name}="[^"]*"', rf'\1android:{name}="{value}"', s, count=1, flags=re.S)
        else:
            s = s.replace("<application\n", f'<application\n        android:{name}="{value}"\n', 1)

    # The session and crypto keys stay on this phone (a restored backup without them can't decrypt anything).
    app_attr("allowBackup", "false")
    app_attr("usesCleartextTraffic", "true")
    app_attr("networkSecurityConfig", "@xml/network_security_config")
    if 'android:windowSoftInputMode' not in s:
        s = s.replace('android:launchMode="singleTask"', 'android:launchMode="singleTask"\n            android:windowSoftInputMode="adjustResize"', 1)
    if 'android:scheme="w4"' not in s:
        s = s.replace(
            "        </activity>",
            "            <!-- w4:// links: sign-in, invites, conversations. -->\n"
            "            <intent-filter>\n"
            '                <action android:name="android.intent.action.VIEW" />\n'
            '                <category android:name="android.intent.category.DEFAULT" />\n'
            '                <category android:name="android.intent.category.BROWSABLE" />\n'
            '                <data android:scheme="w4" />\n'
            "            </intent-filter>\n\n"
            "        </activity>\n\n"
            "        <!-- Reply, typed into a notification. -->\n"
            '        <receiver android:name=".ReplyReceiver" android:exported="false" />',
            1,
        )
    wanted = [
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.CAMERA",
        "android.permission.RECORD_AUDIO",
        "android.permission.MODIFY_AUDIO_SETTINGS",
    ]
    for perm in wanted:
        if perm not in s:
            s = s.replace("</manifest>", f'    <uses-permission android:name="{perm}" />\n</manifest>', 1)
    # A phone without a camera can still have W4 (calls without video).
    if "android.hardware.camera" not in s:
        s = s.replace("</manifest>", '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>', 1)
    p.write_text(s)


def launch_screen() -> None:
    p = RES / "values/styles.xml"
    s = p.read_text()
    s = re.sub(
        r'<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">.*?</style>',
        '<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n'
        '        <item name="windowSplashScreenBackground">#F5F7FA</item>\n'
        '        <item name="windowSplashScreenAnimatedIcon">@drawable/ic_launcher_w4_foreground</item>\n'
        '        <item name="android:background">@drawable/splash_w4</item>\n'
        "    </style>",
        s,
        count=1,
        flags=re.S,
    )
    p.write_text(s)


if __name__ == "__main__":
    gradle()
    resources()
    manifest()
    launch_screen()
    print("Android project customised")
