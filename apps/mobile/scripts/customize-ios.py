#!/usr/bin/env python3
"""Applies W4's changes to the Capacitor iOS project (safe to re-run).

  python3 scripts/customize-ios.py     (from apps/mobile, after `npx cap add ios`)

- native/*.swift (the WebTabs and Notify plugins, W4 Passwords' WebAutofill, the view controller that registers them)
- Main.storyboard and SceneDelegate use Web4ViewController
- Info.plist: name, camera/mic/local-network/Face ID texts, local http, w4:// links
- the app icon (apps/desktop/build/icon-ios.png)
"""
import plistlib, re, shutil, subprocess, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APP = ROOT / "ios/App/App"
PBX = ROOT / "ios/App/App.xcodeproj/project.pbxproj"

def add_sources() -> None:
    s = PBX.read_text()
    for src in sorted((ROOT / "native").glob("*.swift")):
        shutil.copy(src, APP / src.name)
        name = src.name
        if f"path = {name};" in s:
            continue
        ref, bf = (uuid.uuid4().hex[:24].upper() for _ in range(2))
        s = s.replace("/* End PBXBuildFile section */", f"\t\t{bf} /* {name} in Sources */ = {{isa = PBXBuildFile; fileRef = {ref} /* {name} */; }};\n/* End PBXBuildFile section */", 1)
        s = s.replace("/* End PBXFileReference section */", f"\t\t{ref} /* {name} */ = {{isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = {name}; sourceTree = \"<group>\"; }};\n/* End PBXFileReference section */", 1)
        s = re.sub(r"(\n(\t+)(\w+) /\* AppDelegate\.swift \*/,)", lambda m: f"{m.group(1)}\n{m.group(2)}{ref} /* {name} */,", s, count=1)
        s = re.sub(r"(\n(\t+)(\w+) /\* AppDelegate\.swift in Sources \*/,)", lambda m: f"{m.group(1)}\n{m.group(2)}{bf} /* {name} in Sources */,", s, count=1)
        print(f"added {name}")
    PBX.write_text(s)
    subprocess.run(["plutil", "-lint", str(PBX)], check=True, capture_output=True)

def view_controller() -> None:
    """Use Web4ViewController (it registers our plugins), from the storyboard and the scene delegate."""
    p = APP / "Base.lproj/Main.storyboard"
    p.write_text(p.read_text().replace('customClass="CAPBridgeViewController" customModule="Capacitor"', 'customClass="Web4ViewController" customModule="App" customModuleProvider="target"'))
    scene = APP / "SceneDelegate.swift"
    if scene.exists():
        scene.write_text(scene.read_text().replace("rootViewController = CAPBridgeViewController()", "rootViewController = Web4ViewController()"))

def info_plist() -> None:
    p = APP / "Info.plist"
    info = plistlib.loads(p.read_bytes())
    info.update({
        "CFBundleDisplayName": "W4",
        "NSCameraUsageDescription": "W4 uses your camera for video calls.",
        "NSMicrophoneUsageDescription": "W4 uses your microphone for calls and voice messages.",
        "NSLocalNetworkUsageDescription": "W4 connects to a W4 server on your local network.",
        "NSFaceIDUsageDescription": "W4 asks for Face ID before it shows, copies or fills a saved password.",
        "NSAppTransportSecurity": {"NSAllowsLocalNetworking": True, "NSAllowsArbitraryLoadsInWebContent": True},
        "CFBundleURLTypes": [{"CFBundleURLName": "ai.w4.app", "CFBundleURLSchemes": ["w4"]}],
    })
    p.write_bytes(plistlib.dumps(info))

def icon() -> None:
    src = ROOT.parent / "desktop/build/icon-ios.png"
    if src.exists():
        shutil.copy(src, APP / "Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png")

if __name__ == "__main__":
    add_sources()
    view_controller()
    info_plist()
    icon()
    print("iOS project customised")
