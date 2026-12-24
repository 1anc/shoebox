#!/usr/bin/env bash
# Starts a test phone (Android emulator) on a GitHub machine and waits until it's ready.
# Used by both emulator jobs in .github/workflows/android.yml.
set -eo pipefail

sdk="$ANDROID_HOME/cmdline-tools/latest/bin"
image="system-images;android-35;google_apis;x86_64"
# Lets the emulator use the machine's hardware speed-up.
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm.rules
sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=kvm
# "yes" is cut off when sdkmanager is done, which isn't a failure.
(yes || true) | "$sdk/sdkmanager" --install emulator platform-tools "$image" > /dev/null
# The emulator and avdmanager must look for the test phone in the same folder.
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$sdk/avdmanager" create avd -n check -k "$image" -d pixel_6 --force
# The runner's disk is nearly full: give the test phone a small storage.
echo "disk.dataPartition.size=2G" >> "$ANDROID_AVD_HOME/check.avd/config.ini"
sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/.ghcup /usr/local/lib/node_modules/@* || true
df -h "$HOME"
"$ANDROID_HOME/emulator/emulator" -avd check -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot -partition-size 2048 &
adb="$ANDROID_HOME/platform-tools/adb"
timeout 300 "$adb" wait-for-device
timeout 600 bash -c "until [ \"\$('$adb' shell getprop sys.boot_completed | tr -d '\r')\" = 1 ]; do sleep 3; done"
