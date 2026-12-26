#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
sdk=${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK directory}
bt="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
mkdir -p "$out/res/drawable-nodpi" "$out/classes" "$out/dex" "$root/demo-output"
cp "$root/public/icons/hearth-192.png" "$out/res/drawable-nodpi/hearth.png"
"$bt/aapt2" compile --dir "$out/res" -o "$out/res.zip"
"$bt/aapt2" link -o "$out/base.apk" -I "$platform" --manifest "$root/demo/android/AndroidManifest.xml" --version-code 1 --version-name 1.0 "$out/res.zip"
javac --release 8 -classpath "$platform" -d "$out/classes" "$root/demo/android/KitchenActivity.java"
jar cf "$out/app.jar" -C "$out/classes" .
"$bt/d8" --lib "$platform" --min-api 26 --output "$out/dex" "$out/app.jar"
(cd "$out/dex" && zip -q -0 "$out/base.apk" classes.dex)
"$bt/zipalign" -f 4 "$out/base.apk" "$out/aligned.apk"
keytool -genkeypair -keystore "$out/demo.p12" -storetype PKCS12 -storepass android -keypass android -alias hearth -keyalg RSA -keysize 2048 -validity 3650 -dname "CN=Hearth Project Demo"
"$bt/apksigner" sign --ks "$out/demo.p12" --ks-pass pass:android --out "$root/demo-output/Hearth.apk" "$out/aligned.apk"
"$bt/apksigner" verify --verbose "$root/demo-output/Hearth.apk"
"$bt/aapt" dump badging "$root/demo-output/Hearth.apk" | sed -n '1,15p'
