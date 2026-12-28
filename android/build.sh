set -e
cd "$(dirname "$0")/.." && npx vite build && cd android
if [ -n "$ANDROID_HOME" ] && [ -d "$ANDROID_HOME/build-tools" ]; then
  PATH="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1):$PATH"
  J="$(ls -d "$ANDROID_HOME"/platforms/android-* | sort -V | tail -1)/android.jar"
else
  J=/usr/lib/android-sdk/platforms/android-23/android.jar
fi
rm -rf obj && mkdir -p obj assets && cp ../dist/index.html assets/
javac -nowarn --release 8 -encoding utf8 -cp $J -d obj java/Main.java
if command -v d8 >/dev/null; then d8 --lib "$J" --min-api 26 --output . $(find obj -name '*.class')
else dalvik-exchange --dex --min-sdk-version=26 --output=classes.dex obj; fi
aapt package -f -M AndroidManifest.xml -S res -A assets -I $J --min-sdk-version 26 --target-sdk-version 34 -F u.apk
aapt add u.apk classes.dex >/dev/null
zipalign -f 4 u.apk a.apk
[ -f release.jks ] || keytool -genkeypair -keystore release.jks -storepass storynest -keypass storynest -alias sn -keyalg RSA -validity 10000 -dname CN=StoryNest
apksigner sign --ks release.jks --ks-pass pass:storynest --out StoryNest.apk a.apk
apksigner verify StoryNest.apk
rm u.apk a.apk classes.dex
