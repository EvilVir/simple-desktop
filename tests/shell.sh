#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
set -euo pipefail

check() {
    local result
    result=$(shell_eval "(() => {
        const ext = Main.extensionManager.lookup('$UUID').stateObj;
        $1
    })()") || { echo "$result" >&2; exit 1; }
    echo "$result"
    [[ $result == "(true, 'true')" ]] || { echo "Failed: $1" >&2; exit 1; }
}

toggle() {
    local result
    result=$(extension_call "$UUID" "$1")
    [[ $result == '(true,)' ]] || { echo "$result" >&2; exit 1; }
    for ((attempt=0; attempt<50; attempt++)); do
        if [[ $(extension_call "$UUID" GetExtensionInfo) == *"'state': <$2.0>"* ]]; then
            return
        fi
        sleep 0.1
    done
    extension_call "$UUID" GetExtensionErrors >&2
    exit 1
}

sleep 2
echo "Check allocation owners after disable"
for ((i=0; i<${CYCLES:-3}; i++)); do
    toggle EnableExtension 1
    check 'const refs = global.testOwners ??= [];
        refs.push(new WeakRef(ext._primaryPanelController), new WeakRef(ext._overviewIntegration));
        return true;'
    if ((i == 0)); then
        check 'ext._queueRebuild(); return true;'
        sleep 0.4
        check 'return !!ext._primaryPanelController &&
            ext._primaryPanelController !== global.testOwners[0].deref();'
    fi
    toggle DisableExtension 2
done
sleep 0.5
for pass in 1 2 3; do
    shell_eval '(imports.system.gc(), true)'
done
check 'const retained = global.testOwners.filter(ref => ref.deref()).length;
    delete global.testOwners;
    return retained === 0 || "Retained owners: " + retained;'
[[ $(extension_call "$UUID" GetExtensionErrors) == '(@as [],)' ]]
