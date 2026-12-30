"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);

    let monitorRunning = false;
    let diagnosticRunning = false;
    let gamingMode = false;
    let visualMode = false;
    let latestMetrics = {};
    let moduleDir = "";
    let moduleVersion = "1.0.0";
    let callbackSeq = 0;
    let targetGame = "";
    let gameModeDetail = "Pilih target game (opsional), lalu nyalakan Gaming Mode.";
    let autoEnabled = false;
    let autoStatusDetail = "Auto-Apply nonaktif. Aktifkan agar plugin mengatur game otomatis walau WebUI ditutup.";
    let gamingBusy = false;
    let autoBusy = false;
    let launchBusy = false;

    const PLUGIN_ID = "nexus_game_optimizer";
    const SCRIPT_PATH = "$AXERONDIR/plugins/" + PLUGIN_ID + "/nexus.sh";

    const setText = (id, value) => {
        const el = $(id);
        if (el) el.textContent = value;
    };

    function setSystemStatus(state) {
        const box = $("systemStatusBox");
        const label = $("systemStatus");
        if (label) {
            label.textContent =
                state === "online" ? "SYSTEM ONLINE" :
                state === "error" ? "SYSTEM ERROR" : "SYSTEM CHECKING";
        }
        if (box) {
            box.classList.toggle("online", state === "online");
            box.classList.toggle("offline", state === "error");
        }
    }

    function resolveModuleDir(raw) {
        if (!raw) return "";
        if (typeof raw === "string") return raw;
        if (typeof raw === "object") {
            if (typeof raw.path === "string") return raw.path;
            if (typeof raw.absolutePath === "string") return raw.absolutePath;
        }
        return "";
    }

    function execOnce(bridge, command, optionsJson) {
        return new Promise((resolve, reject) => {
            const cbName = "__nexus_cb_" + Date.now() + "_" + (++callbackSeq);
            let settled = false;

            const cleanup = () => {
                try {
                    delete window[cbName];
                } catch (_) {
                    window[cbName] = undefined;
                }
            };

            const finish = (fn, value) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                cleanup();
                fn(value);
            };

            const timer = setTimeout(() => {
                finish(reject, new Error("Command timed out (20s)"));
            }, 20000);

            window[cbName] = (errno, stdout, stderr) => {
                if (Number(errno) !== 0) {
                    const message =
                        String(stderr || stdout || "").trim() ||
                        ("Command failed (exit " + errno + ")");
                    finish(reject, new Error(message));
                    return;
                }
                finish(resolve, String(stdout || ""));
            };

            try {
                bridge.exec(command, optionsJson, cbName);
            } catch (error) {
                const err = error instanceof Error ? error : new Error(String(error));
                err.tryNextBridge = true;
                finish(reject, err);
            }
        });
    }

    /*
     * AxManager WebUI bridge: ksu.exec / Axeron.exec (callback variants).
     * The shell command runs through AxManager's server with its privileges.
     */
    const api = {
        exec(command, options) {
            const optionsJson = JSON.stringify(options || {});
            const bridges = [];
            if (window.ksu && typeof window.ksu.exec === "function") {
                bridges.push({ name: "ksu.exec", obj: window.ksu });
            }
            if (window.Axeron && typeof window.Axeron.exec === "function") {
                bridges.push({ name: "Axeron.exec", obj: window.Axeron });
            }
            if (!bridges.length) {
                return Promise.reject(new Error("Axeron/ksu API unavailable"));
            }

            let index = 0;
            const tryNext = () => {
                if (index >= bridges.length) {
                    return Promise.reject(new Error("Axeron/ksu API unavailable"));
                }
                const bridge = bridges[index++];
                return execOnce(bridge.obj, command, optionsJson).catch(error => {
                    if (error && error.tryNextBridge && index < bridges.length) {
                        return tryNext();
                    }
                    throw error;
                });
            };
            return tryNext();
        },

        toast(message) {
            try {
                if (window.ksu && typeof window.ksu.toast === "function") {
                    return window.ksu.toast(message);
                }
                if (window.Axeron && typeof window.Axeron.toast === "function") {
                    return window.Axeron.toast(message);
                }
            } catch (_) {
                /* ignore */
            }
        },

        moduleInfo() {
            try {
                if (window.ksu && typeof window.ksu.moduleInfo === "function") {
                    const raw = window.ksu.moduleInfo();
                    if (typeof raw === "string") return JSON.parse(raw);
                    if (raw && typeof raw === "object") return raw;
                }
            } catch (_) {
                /* ignore */
            }
            return null;
        }
    };

    const apiLabel = (window.ksu && typeof window.ksu.exec === "function") ? "ksu.exec"
        : (window.Axeron && typeof window.Axeron.exec === "function") ? "Axeron.exec"
        : "unavailable";

    const info = api.moduleInfo();
    if (info) {
        const dir = resolveModuleDir(info.moduleDir);
        if (dir) moduleDir = dir;
        if (info.version) moduleVersion = String(info.version);
    }
    setText("appVersion", "VERSION " + moduleVersion + " | NO ROOT");

    function shellQuote(value) {
        return "'" + String(value).replace(/'/g, "'\\''") + "'";
    }

    function runScript(command, packageArg, extraArg) {
        const safeCommand = String(command || "").replace(/[^a-zA-Z0-9_-]/g, "");
        let cmd;
        // moduleInfo().moduleDir is a Java File; Gson serializes it as
        // {"path":"/data/.../plugins/nexus_game_optimizer"} instead of a plain
        // string. Never pass that object as options.cwd (it breaks `cd`).
        if (moduleDir) {
            const script = moduleDir.replace(/\/+$/, "") + "/nexus.sh";
            cmd = "sh " + shellQuote(script) + " " + safeCommand;
        } else {
            // Fallback: WebUI commands inherit AXERONDIR from the AxManager server.
            cmd = "sh " + SCRIPT_PATH + " " + safeCommand;
        }
        if (typeof packageArg === "string" && packageArg.trim()) {
            const pkg = packageArg.trim();
            if (!(/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(pkg) || /^NEXUS-[0-9a-fA-F]{8}-[0-9a-fA-F]{128}$/.test(pkg))) {
                return Promise.reject(new Error("Invalid package name: " + pkg));
            }
            cmd += " " + shellQuote(pkg);
            if (typeof extraArg === "string" && /^[01]{2}$/.test(extraArg)) {
                cmd += " " + shellQuote(extraArg);
            }
        }
        return api.exec(cmd);
    }

    function parseKeyValues(output) {
        const result = {};
        String(output || "").split(/\r?\n/).forEach(line => {
            const trimmed = line.trim();
            if (!trimmed) return;
            const idx = trimmed.indexOf("=");
            if (idx > 0) {
                result[trimmed.slice(0, idx)] = trimmed.slice(idx + 1);
            } else if (!result._lines) {
                result._lines = [trimmed];
            } else {
                result._lines.push(trimmed);
            }
        });
        return result;
    }

    function splitStatus(value) {
        const raw = String(value || "");
        const idx = raw.indexOf("|");
        if (idx < 0) return { code: raw, detail: "" };
        return { code: raw.slice(0, idx), detail: raw.slice(idx + 1) };
    }

    function parseMemory(output) {
        const total = output.match(/MemTotal:\s*(\d+)/);
        if (!total) return null;

        let availableKb = 0;
        const available = output.match(/MemAvailable:\s*(\d+)/);
        if (available) {
            availableKb = Number(available[1]);
        } else {
            const free = output.match(/MemFree:\s*(\d+)/);
            const buffers = output.match(/Buffers:\s*(\d+)/);
            const cached = output.match(/Cached:\s*(\d+)/);
            availableKb =
                Number(free ? free[1] : 0) +
                Number(buffers ? buffers[1] : 0) +
                Number(cached ? cached[1] : 0);
        }

        const totalMB = Number(total[1]) / 1024;
        const availableMB = availableKb / 1024;
        if (!totalMB) return null;
        const usedMB = Math.max(0, totalMB - availableMB);

        return {
            total: totalMB,
            used: usedMB,
            percent: Math.min(100, Math.round(usedMB / totalMB * 100))
        };
    }

    function parseBattery(output) {
        const level = output.match(/level:\s*(\d+)/);
        const temp = output.match(/temperature:\s*(\d+)/);
        const status = output.match(/status:\s*(\d+)/);

        if (!level) return null;

        const states = {
            1: "Unknown",
            2: "Charging",
            3: "Discharging",
            4: "Not charging",
            5: "Full"
        };

        return {
            level: Number(level[1]),
            temperature: temp ? Number(temp[1]) / 10 : null,
            status: states[Number(status ? status[1] : 0)] || "Unknown"
        };
    }

    function parseCpuInfo(output) {
        const match = output.match(
            /(\d+(?:\.\d+)?)%\s*TOTAL:\s*(\d+(?:\.\d+)?)%\s*user\s*\+\s*(\d+(?:\.\d+)?)%\s*kernel/
        );

        if (match) {
            return {
                total: Number(match[1]),
                user: Number(match[2]),
                kernel: Number(match[3])
            };
        }

        const fallback = output.match(/(\d+(?:\.\d+)?)%\s*TOTAL/);

        return fallback
            ? { total: Number(fallback[1]), user: null, kernel: null }
            : null;
    }

    function friendlyModel(model) {
        if (/^Infinix X6837$/i.test(model)) return "Infinix Hot 40 Pro";
        return model;
    }

    function createEnginePanels() {
        if ($("nexusEngines")) return;

        const section = document.createElement("section");
        section.className = "section";
        section.id = "nexusEngines";

        section.innerHTML = `
            <div class="section-heading">
                <h3>NEXUS INTELLIGENCE ENGINE</h3>
                <span>LIVE ANALYSIS</span>
            </div>
            <div class="optimization-card">
                <div><strong>Lag Engine</strong>
                <small id="lagResult">Waiting for measurements.</small></div>
            </div>
            <div class="optimization-card">
                <div><strong>Smart Analysis</strong>
                <small id="smartResult">Waiting for system data.</small></div>
            </div>
            <div class="optimization-card">
                <div><strong>Safe Action Engine</strong>
                <small id="safeResult">No system modifications will be performed.</small></div>
            </div>
        `;

        const main = document.querySelector("main");
        const anchor = $("optimizationProfile") ? $("optimizationProfile").closest(".section") : null;

        if (main && anchor) {
            main.insertBefore(section, anchor.nextSibling);
        }
    }

    function createDiagnosticPanel() {
        if ($("nexusDiagnostic")) return;

        const section = document.createElement("section");
        section.className = "section";
        section.id = "nexusDiagnostic";

        section.innerHTML = `
            <div class="section-heading">
                <h3>ACTIVITY DIAGNOSTICS</h3>
                <span>RAW ANDROID DATA</span>
            </div>
            <div class="optimization-card">
                <div>
                    <strong>Activity Service</strong>
                    <small id="activityDiagnostic">Waiting for diagnostic...</small>
                </div>
            </div>
            <div class="optimization-card">
                <div>
                    <strong>Window Service</strong>
                    <small id="windowDiagnostic">Waiting for diagnostic...</small>
                </div>
            </div>
            <div class="optimization-card">
                <div>
                    <strong>Foreground Detection</strong>
                    <small id="foregroundDiagnostic">Waiting for diagnostic...</small>
                </div>
            </div>
            <div class="optimization-card">
                <div>
                    <strong>API Bridge</strong>
                    <small id="apiBridge">Checking...</small>
                </div>
            </div>
            <div class="optimization-card">
                <div>
                    <strong>Plugin Folder</strong>
                    <small id="pluginDir">Checking...</small>
                </div>
            </div>
            <div class="optimization-card">
                <div>
                    <strong>Shell Test</strong>
                    <small id="apiTestResult">Not tested</small>
                </div>
            </div>
        `;

        const main = document.querySelector("main");

        if (main) main.appendChild(section);
    }

    function renderAlerts(alerts) {
        const panel = $("alertPanel");
        if (!panel) return;

        setText("alertCount", alerts.length + " ALERTS");

        if (!alerts.length) {
            panel.innerHTML =
                '<div class="alert-empty">No performance warnings detected.</div>';
            return;
        }

        panel.innerHTML = alerts.map(a => `
            <div class="alert-card ${a.level}">
                <span class="alert-indicator"></span>
                <div class="alert-content">
                    <strong>${a.title}</strong>
                    <small>${a.message}</small>
                </div>
            </div>
        `).join("");
    }

    function analyze(data) {
        const alerts = [];

        if (data.ram && data.ram.percent >= 90) {
            alerts.push({
                level: "critical",
                title: "High RAM Usage",
                message: "Available memory is low. Press BOOST to clean background processes, or close apps manually."
            });
        } else if (data.ram && data.ram.percent >= 80) {
            alerts.push({
                level: "warning",
                title: "RAM Usage Elevated",
                message: "Memory usage is elevated."
            });
        }

        if (data.cpu && data.cpu.total >= 90) {
            alerts.push({
                level: "warning",
                title: "High CPU Activity",
                message: "Processor activity is currently high."
            });
        }

        if (data.battery && data.battery.temperature !== null) {
            if (data.battery.temperature >= 40) {
                alerts.push({
                    level: "critical",
                    title: "Battery Temperature High",
                    message: "Pause gaming and allow the device to cool naturally."
                });
            } else if (data.battery.temperature >= 38) {
                alerts.push({
                    level: "warning",
                    title: "Battery Temperature Elevated",
                    message: "Monitor device temperature."
                });
            }
        }

        renderAlerts(alerts);

        setText(
            "lagResult",
            data.cpu ? ("CPU activity: " + data.cpu.total + "%")
                : "CPU measurement unavailable."
        );

        let analysis = "System measurements are within monitored limits.";

        if (data.ram && data.ram.percent >= 80) {
            analysis = "Memory pressure detected. Consider closing unused applications.";
        }

        if (data.battery && data.battery.temperature !== null &&
            data.battery.temperature >= 38) {
            analysis = "Battery temperature elevated. Consider taking a break.";
        }

        setText("smartResult", analysis);

        setText(
            "safeResult",
            visualMode
                ? "Recommended: lower graphics and visual effects in-game."
                : "Use the game's settings to balance graphics and performance."
        );
    }

    function extractPackage(output) {
        const patterns = [
            /mResumedActivity:\s*ActivityRecord\{[^}]*?\s([a-zA-Z0-9._]+)\/[a-zA-Z0-9._$]+/,
            /topResumedActivity=ActivityRecord\{[^}]*?\s([a-zA-Z0-9._]+)\/[a-zA-Z0-9._$]+/,
            /mCurrentFocus=Window\{[^}]*?\su\d+\s([a-zA-Z0-9._]+)\//,
            /mFocusedApp=ActivityRecord\{[^}]*?\s([a-zA-Z0-9._]+)\/[a-zA-Z0-9._$]+/
        ];

        for (const pattern of patterns) {
            const match = output.match(pattern);
            if (match) return match[1];
        }

        return "";
    }

    function extractComponent(line) {
        const match = String(line || "").match(
            /([A-Za-z0-9._]+)\/([A-Za-z0-9._$]+)/
        );
        if (!match) return null;
        return {
            pkg: match[1],
            activity: match[2],
            component: match[1] + "/" + match[2]
        };
    }

    function extractWindowLabel(line) {
        const component = extractComponent(line);
        if (component) return component.component;
        const match = String(line || "").match(
            /mCurrentFocus=Window\{[^}]*\su\d+\s+([^}]+)\}/
        );
        return match ? match[1].trim() : "";
    }

    function formatComponent(component) {
        if (!component) return "";
        const activity = String(component.activity || "").replace(/^.*\./, "");
        return component.pkg + (activity ? " — " + activity : "");
    }

    async function testShell() {
        setText("apiTestResult", "Testing...");
        try {
            const output = await runScript("ping");
            if (output.trim() === "NEXUS_API_OK") {
                setText("apiTestResult", "OK - shell command executed");
                return true;
            }
            setText(
                "apiTestResult",
                "Unexpected response: " + output.trim().slice(0, 120)
            );
            return false;
        } catch (error) {
            setText(
                "apiTestResult",
                "ERROR: " + String(error.message || error).slice(0, 300)
            );
            return false;
        }
    }

    async function updateDeviceInfo() {
        try {
            const output = await runScript("info");
            const lines = output.split(/\r?\n/).map(line => line.trim());
            const model = lines[0] || "";
            const android = lines[1] || "";
            const sdk = lines[2] || "";

            setText("deviceName", model ? friendlyModel(model) : "Unknown device");
            setText(
                "androidVersion",
                android
                    ? "Android " + android + (sdk ? " (SDK " + sdk + ")" : "")
                    : "Unknown"
            );
        } catch (error) {
            setText("deviceName", "Unavailable");
            setText("androidVersion", "Unavailable");
        }
    }

    async function loadApps() {
        const select = $("gameSelect");
        if (!select) return;

        try {
            const output = await runScript("apps");
            const packages = output
                .split(/\r?\n/)
                .map(line => line.trim())
                .filter(pkg => /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(pkg));
            const unique = Array.from(new Set(packages))
                .sort((a, b) => a.localeCompare(b));

            let saved = "";
            try {
                saved = localStorage.getItem("nexus_target_game") || "";
            } catch (_) {
                saved = "";
            }

            select.innerHTML = "";
            const none = document.createElement("option");
            none.value = "";
            none.textContent = "— Tanpa target game (animasi saja) —";
            select.appendChild(none);

            unique.forEach(pkg => {
                const option = document.createElement("option");
                option.value = pkg;
                option.textContent = pkg;
                select.appendChild(option);
            });

            if (saved && unique.includes(saved)) {
                select.value = saved;
            }
            targetGame = select.value;
        } catch (_) {
            select.innerHTML = "";
            const option = document.createElement("option");
            option.value = "";
            option.textContent = "Daftar aplikasi tidak tersedia";
            select.appendChild(option);
            targetGame = "";
        }
        syncControlState();
    }

    function describeGameMode(kv, pkg) {
        let gm = splitStatus(kv.GAME_MODE || "SKIPPED");
        if (gm.code === "OK_OVERLAY") {
            gm = { code: "NOT_SUPPORTED", detail: "mode overlay lama sudah dibersihkan" };
        }
        if (gm.code === "OK") {
            return "Animasi 0.5x + Android Game Mode performance aktif untuk " + pkg + ".";
        }
        if (gm.code === "NOT_SUPPORTED") {
            return "Animasi 0.5x aktif. Game Mode performance tidak didukung " +
                pkg + (gm.detail ? " (" + gm.detail + ")" : "") + ".";
        }
        if (gm.code === "INVALID") {
            return "Animasi 0.5x aktif. Nama package target tidak valid.";
        }
        if (gm.code === "UNAVAILABLE") {
            return "Animasi 0.5x aktif. Perintah cmd tidak tersedia di perangkat ini.";
        }
        return "Animasi 0.5x aktif. Pilih target game untuk mengaktifkan Android Game Mode performance.";
    }

    function selectTargetIfAvailable(pkg) {
        if (!pkg) return false;
        const select = $("gameSelect");
        if (!select) return false;
        const available = Array.from(select.options || [])
            .some(option => option.value === pkg);
        if (!available) return false;
        select.value = pkg;
        targetGame = pkg;
        setText(
            "launchGameStatus",
            "Target dipilih: " + pkg + ". Tekan BUKA GAME untuk membuka aplikasi."
        );
        try {
            localStorage.setItem("nexus_target_game", pkg);
        } catch (_) {
            /* ignore */
        }
        return true;
    }

    function syncControlState() {
        const gamingButton = $("gamingToggle");
        const autoButton = $("autoToggle");
        const select = $("gameSelect");
        const launchButton = $("launchGameButton");
        if (gamingButton) {
            // Auto-Apply ON mengunci tombol manual, kecuali saat manual masih ON
            // (kondisi paused) supaya user tetap bisa mematikannya.
            gamingButton.disabled = gamingBusy || autoBusy || (autoEnabled && !gamingMode);
        }
        if (autoButton) {
            autoButton.disabled = autoBusy || gamingBusy;
        }
        if (select) {
            select.disabled = gamingBusy || autoBusy;
        }
        if (launchButton) {
            launchButton.disabled = launchBusy || !targetGame;
        }
    }

    async function loadGamingStatus() {
        try {
            const output = await runScript("gaming-status");
            gamingMode = output.trim().toUpperCase() === "ON";
        } catch (_) {
            gamingMode = false;
        }

        if (gamingMode) {
            try {
                const state = parseKeyValues(await runScript("game-current"));
                if (state.GAME_PKG) {
                    selectTargetIfAvailable(state.GAME_PKG);
                    gameModeDetail = describeGameMode(
                        { GAME_MODE: state.GAME_RESULT || "OK" },
                        state.GAME_PKG
                    );
                } else {
                    gameModeDetail = "Animasi 0.5x aktif. Game Mode API belum diterapkan (target game belum dipilih).";
                }
            } catch (_) {
                gameModeDetail = "Animasi 0.5x aktif.";
            }
        } else {
            gameModeDetail = "Animasi normal. Pilih target game (opsional) lalu nyalakan Gaming Mode.";
        }
        renderGamingUi();
    }

    function renderGamingUi() {
        const button = $("gamingToggle");
        if (button) {
            button.textContent = gamingMode ? "ON" : "OFF";
            button.classList.toggle("active", gamingMode);
            button.setAttribute("aria-pressed", String(gamingMode));
        }

        setText(
            "optimizationDescription",
            gamingMode
                ? "Gaming Mode aktif: animasi sistem 0.5x + Android Game Mode performance untuk target game. Semua dikembalikan saat OFF."
                : autoEnabled
                    ? "Auto-Apply aktif: Gaming Mode diterapkan otomatis saat target game dibuka. Matikan Auto-Apply untuk memakai toggle manual."
                    : "Gaming Mode: ubah animasi sistem ke 0.5x dan aktifkan Android Game Mode performance untuk target game. Overlay paksa tidak dipakai agar game tidak gagal dibuka."
        );
        setText("gameModeStatus", gameModeDetail);
        syncControlState();
    }

    async function setGamingMode(next) {
        gamingBusy = true;
        syncControlState();

        try {
            const select = $("gameSelect");
            const pkg = select ? select.value : targetGame;
            targetGame = pkg || "";

            const output = next
                ? await runScript("gaming-on", targetGame || undefined)
                : await runScript("gaming-off");
            const kv = parseKeyValues(output);
            const lines = kv._lines || [];

            if (!next) {
                gamingMode = false;
                gameModeDetail = "Animasi normal. Android Game Mode direset ke standard.";
                api.toast("Gaming Mode OFF");
            } else {
                gamingMode = lines.some(line => line.toUpperCase() === "ON");
                if (!gamingMode) {
                    throw new Error("unexpected response from nexus.sh");
                }
                gameModeDetail = describeGameMode(kv, targetGame);
                if (kv.GAME_MODE === "OK") {
                    api.toast("Gaming Mode ON: animasi + Game Mode " + targetGame);
                } else if (String(kv.GAME_MODE || "").indexOf("NOT_SUPPORTED") === 0) {
                    api.toast("Animasi ON; Game Mode tidak didukung game ini");
                } else {
                    api.toast("Gaming Mode ON (animasi 0.5x)");
                }
                try {
                    if (targetGame) localStorage.setItem("nexus_target_game", targetGame);
                } catch (_) {
                    /* ignore */
                }
            }

            renderGamingUi();
            analyze(latestMetrics);
            loadAutoStatus();
        } catch (error) {
            const message = String(error.message || error);
            api.toast("Gaming Mode failed: " + message);
            setText("gameModeStatus", "Gagal: " + message);
        } finally {
            gamingBusy = false;
            syncControlState();
        }
    }

    function describeAutoStatus(kv) {
        const enabled = String(kv.AUTO || "").toUpperCase() === "ON";
        const target = kv.AUTO_TARGET || "";
        const applied = kv.AUTO_APPLIED || "";
        const last = kv.AUTO_LAST || "";
        const alive = String(kv.AUTO_ALIVE || "") === "1";
        const paused = String(kv.AUTO_PAUSED || "") === "1";
        const result = splitStatus(kv.AUTO_RESULT || "");

        if (!enabled) {
            return "Auto-Apply nonaktif. Aktifkan agar plugin mengatur game otomatis walau WebUI ditutup.";
        }
        if (!alive) {
            return "Auto-Apply aktif untuk " + (target || "-") +
                ", tapi service background belum berjalan. Coba toggle OFF lalu ON.";
        }
        if (paused) {
            return "Auto-Apply aktif, tapi dijeda karena Gaming Mode manual sedang ON. " +
                "Matikan Gaming Mode manual untuk melanjutkan auto.";
        }
        if (applied) {
            let extra = "";
            if (result.code === "OK") {
                extra = " Game Mode performance aktif.";
            } else if (result.code === "NOT_SUPPORTED" || result.code === "OK_OVERLAY") {
                extra = " Game Mode tidak didukung game ini (animasi tetap 0.5x).";
            } else if (result.code === "UNAVAILABLE") {
                extra = " Perintah cmd tidak tersedia (animasi tetap 0.5x).";
            }
            return "Auto-Apply aktif: Gaming Mode otomatis diterapkan untuk " + applied + "." + extra +
                (last ? " Foreground terakhir: " + last + "." : "");
        }
        return "Auto-Apply aktif. Target: " + (target || "-") +
            ". Menunggu game dibuka" +
            (last ? " (foreground terakhir: " + last + ")" : "") + ".";
    }

    async function loadAutoStatus() {
        try {
            const kv = parseKeyValues(await runScript("auto-status"));
            autoEnabled = String(kv.AUTO || "").toUpperCase() === "ON";
            if (autoEnabled && kv.AUTO_TARGET) {
                selectTargetIfAvailable(kv.AUTO_TARGET);
            }
            autoStatusDetail = describeAutoStatus(kv);
        } catch (error) {
            autoEnabled = false;
            autoStatusDetail = "Gagal membaca status Auto-Apply: " + String(error.message || error);
        }
        renderAutoUi();
    }

    function renderAutoUi() {
        const button = $("autoToggle");
        if (button) {
            button.textContent = autoEnabled ? "ON" : "OFF";
            button.classList.toggle("active", autoEnabled);
            button.setAttribute("aria-pressed", String(autoEnabled));
        }
        setText("autoModeStatus", autoStatusDetail);
        setText(
            "optimizationDescription",
            autoEnabled
                ? "Auto-Apply aktif: Gaming Mode diterapkan otomatis saat target game dibuka. Matikan Auto-Apply untuk memakai toggle manual."
                : gamingMode
                    ? "Gaming Mode aktif: animasi sistem 0.5x + Android Game Mode performance untuk target game. Semua dikembalikan saat OFF."
                    : "Gaming Mode: ubah animasi sistem ke 0.5x dan aktifkan Android Game Mode performance untuk target game."
        );
        syncControlState();
    }

    async function setAutoMode(next) {
        autoBusy = true;
        syncControlState();

        try {
            const select = $("gameSelect");
            const pkg = select ? select.value : targetGame;
            targetGame = pkg || "";

            if (next && !targetGame) {
                setText("autoModeStatus", "Pilih target game dulu sebelum mengaktifkan Auto-Apply.");
                api.toast("Pilih target game dulu untuk Auto-Apply");
                return;
            }

            const output = next
                ? await runScript("auto-on", targetGame)
                : await runScript("auto-off");
            const kv = parseKeyValues(output);

            if (next && String(kv.AUTO || "").toUpperCase() !== "ON") {
                throw new Error(kv.ERROR || "Auto-Apply gagal diaktifkan");
            }

            if (next) {
                // auto-on mengembalikan setting Gaming Mode manual bila sedang aktif.
                if (gamingMode) {
                    try {
                        const status = await runScript("gaming-status");
                        gamingMode = status.trim().toUpperCase() === "ON";
                    } catch (_) {
                        gamingMode = false;
                    }
                    if (!gamingMode) {
                        gameModeDetail = "Gaming Mode manual nonaktif. Auto-Apply yang mengatur game sekarang.";
                        setText("gameModeStatus", gameModeDetail);
                        renderGamingUi();
                    }
                }
                api.toast("Auto-Apply ON untuk " + targetGame);
                try {
                    localStorage.setItem("nexus_target_game", targetGame);
                } catch (_) {
                    /* ignore */
                }
            } else {
                api.toast("Auto-Apply OFF");
                if (!gamingMode) {
                    gameModeDetail = "Animasi normal. Pilih target game (opsional) lalu nyalakan Gaming Mode.";
                }
            }

            await loadAutoStatus();
            if (!gamingMode) renderGamingUi();
            updateMonitor();
        } catch (error) {
            api.toast("Auto-Apply failed: " + String(error.message || error));
            setText("autoModeStatus", "Gagal: " + String(error.message || error));
        } finally {
            autoBusy = false;
            syncControlState();
        }
    }

    async function launchSelectedGame() {
        const select = $("gameSelect");
        const pkg = (select ? select.value : targetGame) || "";
        targetGame = pkg;

        if (!pkg) {
            setText("launchGameStatus", "Pilih game/aplikasi dulu sebelum menekan BUKA GAME.");
            api.toast("Pilih game dulu");
            return;
        }

        launchBusy = true;
        const button = $("launchGameButton");
        if (button) button.textContent = "MEMBUKA...";
        setText("launchGameStatus", "Membuka " + pkg + " lewat perintah resmi Android...");
        syncControlState();

        try {
            const output = await runScript("launch", pkg);
            const kv = parseKeyValues(output);
            const launch = splitStatus(kv.LAUNCH || "FAILED");

            if (launch.code === "OK") {
                setText(
                    "launchGameStatus",
                    "Game dibuka: " + pkg +
                    (launch.detail ? " (" + launch.detail + ")" : "") + "."
                );
                api.toast("Membuka " + pkg);
            } else if (launch.code === "INVALID") {
                setText("launchGameStatus", "Nama package target tidak valid.");
                api.toast("Package target tidak valid");
            } else if (launch.code === "UNAVAILABLE") {
                setText(
                    "launchGameStatus",
                    "Perintah am/monkey tidak tersedia di perangkat ini."
                );
                api.toast("Tidak bisa membuka game dari shell");
            } else {
                setText(
                    "launchGameStatus",
                    "Gagal membuka " + pkg + ": " +
                    (launch.detail || "am start gagal") + "."
                );
                api.toast("Gagal membuka " + pkg);
            }
        } catch (error) {
            const message = String(error.message || error);
            setText("launchGameStatus", "Gagal membuka " + pkg + ": " + message);
            api.toast("Gagal membuka game: " + message);
        } finally {
            launchBusy = false;
            if (button) button.textContent = "BUKA GAME";
            syncControlState();
        }
    }

    async function runBoost() {
        const button = $("boostButton");
        if (button) button.disabled = true;
        setText("boostStatus", "Membersihkan proses background...");

        try {
            const output = await runScript("boost");
            const kv = parseKeyValues(output);
            const boost = splitStatus(kv.BOOST || "FAILED");

            if (boost.code === "OK") {
                const before = kv.RAM_BEFORE || "?";
                const after = kv.RAM_AFTER || "?";
                const freed = Number(kv.FREED || 0);
                const freedText = Number.isFinite(freed)
                    ? (freed >= 0 ? "+" + freed : String(freed)) + " MB"
                    : "--";
                setText(
                    "boostStatus",
                    "Selesai. RAM tersedia: " + before + " → " + after +
                    " MB (selisih " + freedText + "). Proses foreground tidak ditutup."
                );
                api.toast("Boost selesai: " + freedText + " RAM");
                updateMonitor();
            } else {
                setText("boostStatus", "Boost gagal: " + (String(output).includes("PRO_REQUIRED") ? "fitur PRO - aktifkan license key di bagian License PRO." : (boost.detail || "am kill-all error")));
                api.toast("Boost gagal");
            }
        } catch (error) {
            setText("boostStatus", "Boost gagal: " + String(error.message || error));
            api.toast("Boost gagal");
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function updateGovernor() {
        try {
            const output = await runScript("governor");
            const kv = parseKeyValues(output);
            const governors = {};
            let cores = 0;

            Object.keys(kv).forEach(key => {
                if (/^GOV_CPU\d+$/.test(key)) {
                    const value = String(kv[key] || "").trim();
                    if (!value) return;
                    governors[value] = (governors[value] || 0) + 1;
                    cores++;
                }
            });

            const summary = Object.keys(governors)
                .map(name => name + " (" + governors[name] + " core)")
                .join(", ");
            const isRoot = String(kv.UID || "") === "0";
            const mode = isRoot ? "Root" : "Shell (non-root)";
            const note = isRoot
                ? " Mode root terdeteksi; fitur ubah governor belum diaktifkan di versi ini."
                : " Mode shell non-root: governor hanya bisa dipantau, tidak bisa diubah tanpa root.";

            if (summary && cores > 0) {
                setText("governorStatus", mode + " • Governor: " + summary + "." + note);
            } else if (kv.GOV_NONE) {
                setText("governorStatus", mode + " • Data governor CPU tidak tersedia di perangkat ini.");
            } else {
                setText("governorStatus", mode + " • Data governor CPU kosong." + note);
            }
        } catch (error) {
            setText("governorStatus", "Gagal membaca governor: " + String(error.message || error));
        }
    }

    async function updateGameDetection() {
        if (diagnosticRunning || document.hidden) return;
        diagnosticRunning = true;

        try {
            const combined = await runScript("foreground");
            const lines = combined
                .split(/\r?\n/)
                .map(line => line.trim())
                .filter(Boolean);

            const activityLine = lines.find(line =>
                /mResumedActivity|topResumedActivity/i.test(line)
            ) || "";
            const windowLine = lines.find(line =>
                /mCurrentFocus|mFocusedApp/i.test(line)
            ) || "";

            const activityComponent = extractComponent(activityLine);
            const windowComponent = extractComponent(windowLine);
            const windowLabel = extractWindowLabel(windowLine);
            const packageName =
                (activityComponent && activityComponent.pkg) ||
                (windowComponent && windowComponent.pkg) ||
                extractPackage(combined);

            if (activityComponent) {
                setText(
                    "activityDiagnostic",
                    "Resumed: " + formatComponent(activityComponent)
                );
            } else if (activityLine) {
                setText("activityDiagnostic", "Resumed activity detected (format not recognized)");
            } else {
                setText("activityDiagnostic", "No resumed activity reported by Android");
            }

            if (windowComponent) {
                setText("windowDiagnostic", "Focused: " + formatComponent(windowComponent));
            } else if (windowLabel) {
                setText("windowDiagnostic", "Focused: " + windowLabel);
            } else if (windowLine) {
                setText("windowDiagnostic", "Window focus detected (format not recognized)");
            } else {
                setText("windowDiagnostic", "No focused window reported by Android");
            }

            if (packageName) {
                setText("activeGameName", packageName);
                setText("activeGameDetail", "Foreground application detected");
                setText("gameDetectionStatus", "APP DETECTED");
                setText("foregroundDiagnostic", "Foreground package: " + packageName);
            } else {
                setText("activeGameName", "No application detected");
                setText("activeGameDetail", "Open an app, then check diagnostics again");
                setText("gameDetectionStatus", "DIAGNOSTIC");
                setText(
                    "foregroundDiagnostic",
                    "No foreground package detected"
                );
            }
        } catch (error) {
            const message = String(error.message || error);

            setText("activeGameName", "Detection unavailable");
            setText("activeGameDetail", message);
            setText("gameDetectionStatus", "LIMITED");
            setText("activityDiagnostic", "Activity service unavailable");
            setText("windowDiagnostic", "Window service unavailable");
            setText("foregroundDiagnostic", "Shell access error: " + message);
        } finally {
            diagnosticRunning = false;
        }
    }

    async function updateMonitor() {
        if (monitorRunning || document.hidden) return;
        monitorRunning = true;

        try {
            const output = await runScript("monitor");

            const ram = parseMemory(output);
            const battery = parseBattery(output);

            let cpu = null;
            let cpuError = "";

            try {
                const cpuOutput = await runScript("cpu");
                cpu = parseCpuInfo(cpuOutput);

                if (!cpu) cpuError = "CPU summary format unavailable";
            } catch (error) {
                cpuError = String(error.message || error);
            }

            latestMetrics = { ram, battery, cpu };

            if (ram) {
                setText("ramValue", ram.percent + "%");
                setText(
                    "ramDetail",
                    Math.round(ram.used) + " MB / " + Math.round(ram.total) + " MB used"
                );
            } else {
                setText("ramValue", "--");
                setText("ramDetail", "Memory data unavailable");
            }

            if (cpu) {
                setText("cpuValue", cpu.total + "%");
                setText("cpuDetail", "Android CPU summary");
            } else {
                setText("cpuValue", "--");
                setText("cpuDetail", cpuError || "CPU data unavailable");
            }

            if (battery) {
                setText("batteryValue", battery.level + "%");
                setText("batteryDetail", battery.status);

                if (battery.temperature !== null) {
                    setText("tempValue", battery.temperature.toFixed(1) + "°C");
                    setText("tempDetail", "Battery sensor");
                }
            } else {
                setText("batteryValue", "--");
                setText("batteryDetail", "Battery data unavailable");
            }

            analyze(latestMetrics);

            setText("apiStatus", "API: CONNECTED");
            setText("lastUpdate", "Last update: " + new Date().toLocaleTimeString());
            setText("monitorMessage", "System monitoring active.");
            setSystemStatus("online");
        } catch (error) {
            const message = String(error.message || error);
            setText("apiStatus", "API: ERROR");
            setText(
                "monitorMessage",
                "API error: " + message +
                " - pastikan server AxManager aktif, lalu buka ulang WebUI ini."
            );
            setSystemStatus("error");
        } finally {
            monitorRunning = false;
        }
    }

    const gamingButton = $("gamingToggle");

    if (gamingButton) {
        gamingButton.addEventListener("click", () => {
            setGamingMode(!gamingMode);
        });
    }

    const visualButton = $("visualModeButton");

    if (visualButton) {
        visualButton.addEventListener("click", () => {
            visualMode = !visualMode;
            visualButton.textContent = visualMode ? "ON" : "OFF";
            visualButton.classList.toggle("active", visualMode);
            visualButton.setAttribute("aria-pressed", String(visualMode));

            setText(
                "visualModeDescription",
                visualMode
                    ? "Recommended: lower graphics and visual effects in-game."
                    : "Guidance for reducing graphics workload."
            );

            analyze(latestMetrics);
        });
    }

    const gameSelect = $("gameSelect");
    if (gameSelect) {
        gameSelect.addEventListener("change", () => {
            targetGame = gameSelect.value || "";
            try {
                if (targetGame) localStorage.setItem("nexus_target_game", targetGame);
            } catch (_) {
                /* ignore */
            }

            setText(
                "launchGameStatus",
                targetGame
                    ? "Target dipilih: " + targetGame + ". Tekan BUKA GAME untuk membuka aplikasi."
                    : "Pilih game/aplikasi lalu tekan BUKA GAME."
            );

            if (autoEnabled) {
                if (targetGame) {
                    setAutoMode(true);
                } else {
                    setAutoMode(false);
                }
            } else if (gamingMode) {
                setGamingMode(true);
            } else {
                gameModeDetail = targetGame
                    ? "Target dipilih: " + targetGame + ". Nyalakan Gaming Mode untuk menerapkan Game Mode performance."
                    : "Animasi normal. Pilih target game (opsional) lalu nyalakan Gaming Mode.";
                setText("gameModeStatus", gameModeDetail);
            }
            syncControlState();
        });
    }

    const launchButton = $("launchGameButton");
    if (launchButton) {
        launchButton.addEventListener("click", () => {
            launchSelectedGame();
        });
    }

    const boostButton = $("boostButton");
    if (boostButton) {
        boostButton.addEventListener("click", () => {
            runBoost();
        });
    }

    const autoButton = $("autoToggle");
    if (autoButton) {
        autoButton.addEventListener("click", () => {
            setAutoMode(!autoEnabled);
        });
    }

    setText("optimizationProfile", "Universal Gaming Profile");

    createEnginePanels();
    createDiagnosticPanel();

    setText("apiBridge", apiLabel);
    setText("pluginDir", moduleDir || "fallback: $AXERONDIR/plugins/" + PLUGIN_ID);
    setText("apiStatus", "API: CONNECTING...");
    setSystemStatus("checking");

    (async () => {
        const ok = await testShell();
        if (!ok) setSystemStatus("error");
        if (ok) {
            try {
                await runScript("cleanup-overlay");
            } catch (_) {
                /* legacy overlay cleanup is best-effort */
            }
        }
        await loadApps();
        loadProfile();
        loadExtrasStatus();
        await loadGamingStatus();
        await loadAutoStatus();
        updateGovernor();
        updateDeviceInfo();
        updateMonitor();
        updateGameDetection();
    })();

    setInterval(updateMonitor, 5000);
    setInterval(updateGameDetection, 8000);

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) {
            updateMonitor();
            updateGameDetection();
            updateGovernor();
            loadAutoStatus();
            loadExtrasStatus();
            loadProfile();
        }
    });


    // --- Booster: trim, ultra, fps, refresh, dnd, profil ---
    async function loadExtrasStatus() {
        try {
            const out = await runScript("extras-status");
            const kv = parseKeyValues(out);
            refreshOn = kv.REFRESH === "ON";
            dndOn = kv.DND === "ON";
            if (kv.FPS_OVERLAY === "ON" || kv.FPS_OVERLAY === "OFF") {
                fpsOverlayOn = kv.FPS_OVERLAY === "ON";
                const fb = $("fpsOverlayButton");
                if (fb) {
                    fb.textContent = fpsOverlayOn ? "ON" : "OFF";
                    fb.classList.toggle("active", fpsOverlayOn);
                    fb.setAttribute("aria-pressed", String(fpsOverlayOn));
                }
            }
            renderExtraToggles();
        } catch (e) { /* abaikan */ }
    }

    async function runTrimCache() {
        const b = $("trimButton");
        if (b) b.disabled = true;
        setText("trimStatus", "Membersihkan cache aplikasi...");
        try {
            const out = await runScript("trimcache");
            setText("trimStatus", String(out).includes("PRO_REQUIRED") ? "Fitur PRO. Aktifkan license key dulu di bagian License PRO." : String(out).includes("TRIMCACHE=OK") ? "Cache dibersihkan." : "Trim cache selesai dengan catatan: " + String(out).slice(0, 140));
        } catch (e) {
            setText("trimStatus", "Gagal trim cache: " + e);
        }
        if (b) b.disabled = false;
    }

    async function runUltra() {
        const b = $("ultraButton");
        if (b) b.disabled = true;
        setText("ultraStatus", "Menjalankan preset Ultra...");
        try {
            const out = await runScript("ultra");
            if (String(out).includes("PRO_REQUIRED")) {
                setText("ultraStatus", "Fitur PRO. Aktifkan license key dulu di bagian License PRO.");
            } else if (String(out).includes("ULTRA=OK")) {
                setText("ultraStatus", "Ultra selesai. Kembalikan dengan Gaming Mode OFF.");
                api.toast("Ultra selesai");
                updateMonitor();
            } else {
                setText("ultraStatus", "Ultra selesai dengan catatan: " + String(out).slice(0, 160));
            }
        } catch (e) {
            setText("ultraStatus", "Gagal menjalankan Ultra: " + e);
        }
        if (b) b.disabled = false;
    }

    async function runFps() {
        const b = $("fpsButton");
        if (b) b.disabled = true;
        setText("fpsStatus", "Mengukur FPS aplikasi foreground...");
        try {
            const fp = await runScript("foreground-pkg");
            const pkg = String(fp).trim();
            if (!pkg) { setText("fpsStatus", "Aplikasi foreground tidak terdeteksi."); return; }
            const out = await runScript("fps", pkg);
            const kv = parseKeyValues(out);
            setText("fpsValue", (kv.FPS || "0") + " FPS");
            setText("fpsStatus", pkg + " - " + (kv.FRAMES || "0") + " frame terukur (beberapa detik terakhir).");
            const th = await runScript("thermal");
            const tkv = parseKeyValues(th);
            if (tkv.CPU_TEMP) setText("tempDetail", "CPU " + tkv.CPU_TEMP + "°C - Baterai");
        } catch (e) {
            setText("fpsStatus", "Gagal mengukur FPS: " + e);
        }
        if (b) b.disabled = false;
    }

    let refreshOn = false;
    let dndOn = false;
    let profRefresh = true;
    let profDnd = true;

    function renderExtraToggles() {
        const r = $("refreshToggle");
        if (r) { r.textContent = refreshOn ? "ON" : "OFF"; r.classList.toggle("active", refreshOn); r.setAttribute("aria-pressed", String(refreshOn)); }
        const d = $("dndToggle");
        if (d) { d.textContent = dndOn ? "ON" : "OFF"; d.classList.toggle("active", dndOn); d.setAttribute("aria-pressed", String(dndOn)); }
        const pr = $("profileRefreshButton");
        if (pr) { pr.textContent = "Simpan untuk Game Ini — Refresh: " + (profRefresh ? "ON" : "OFF"); pr.classList.toggle("active", profRefresh); pr.setAttribute("aria-pressed", String(profRefresh)); }
        const pd = $("profileDndButton");
        if (pd) { pd.textContent = "Simpan untuk Game Ini — DND: " + (profDnd ? "ON" : "OFF"); pd.classList.toggle("active", profDnd); pd.setAttribute("aria-pressed", String(profDnd)); }
    }

    async function loadProfile() {
        const sel = $("gameSelect");
        const pkg = sel ? sel.value : "";
        if (!pkg) { setText("profileStatus", "Bukan status aktif sekarang. Pilih target game di atas dulu untuk menyimpan profil."); return; }
        try {
            const out = await runScript("profile-get", pkg);
            const kv = parseKeyValues(out);
            profRefresh = kv.refresh !== "0";
            profDnd = kv.dnd !== "0";
            renderExtraToggles();
            setText("profileStatus", "Simpan untuk Game Ini (" + pkg + "): bukan status aktif sekarang, diterapkan otomatis saat Gaming Mode / Auto-Apply aktif.");
        } catch (e) { /* abaikan */ }
    }

    async function saveProfile() {
        const sel = $("gameSelect");
        const pkg = sel ? sel.value : "";
        if (!pkg) { setText("profileStatus", "Pilih target game dulu untuk menyimpan profil."); return; }
        try {
            const out = await runScript("profile-set", pkg, (profRefresh ? "1" : "0") + (profDnd ? "1" : "0"));
            if (String(out).includes("PRO_REQUIRED")) {
                setText("profileStatus", "Profil per-game adalah fitur PRO. Aktifkan license key dulu.");
                return;
            }
            setText("profileStatus", "Profil " + pkg + " disimpan: Refresh " + (profRefresh ? "ON" : "OFF") + ", DND " + (profDnd ? "ON" : "OFF") + ".");
        } catch (e) {
            setText("profileStatus", "Gagal menyimpan profil: " + e);
        }
    }

    const trimButton = $("trimButton");
    if (trimButton) trimButton.addEventListener("click", () => { runTrimCache(); });
    const ultraButton = $("ultraButton");
    if (ultraButton) ultraButton.addEventListener("click", () => { runUltra(); });
    const fpsButton = $("fpsButton");
    if (fpsButton) fpsButton.addEventListener("click", () => { runFps(); });

    let fpsOverlayOn = false;
    const fpsOverlayButton = $("fpsOverlayButton");
    if (fpsOverlayButton) {
        fpsOverlayButton.addEventListener("click", async () => {
            fpsOverlayOn = !fpsOverlayOn;
            fpsOverlayButton.textContent = fpsOverlayOn ? "ON" : "OFF";
            fpsOverlayButton.classList.toggle("active", fpsOverlayOn);
            fpsOverlayButton.setAttribute("aria-pressed", String(fpsOverlayOn));
            try {
                const out = String(await runScript(fpsOverlayOn ? "fps-overlay-on" : "fps-overlay-off"));
                if (out.includes("PRO_REQUIRED")) {
                    fpsOverlayOn = false;
                    fpsOverlayButton.textContent = "OFF";
                    fpsOverlayButton.classList.toggle("active", false);
                    fpsOverlayButton.setAttribute("aria-pressed", "false");
                    setText("fpsOverlayStatus", "Fitur PRO. Aktifkan license key dulu di bagian License PRO.");
                    api.toast("Fitur PRO");
                } else if (out.includes("INSTALL_FAILED")) {
                    fpsOverlayOn = false;
                    fpsOverlayButton.textContent = "OFF";
                    fpsOverlayButton.classList.toggle("active", false);
                    fpsOverlayButton.setAttribute("aria-pressed", "false");
                    setText("fpsOverlayStatus", "Gagal memasang APK FPS Overlay otomatis. Aktifkan 'Install via USB' atau pasang fpsoverlay.apk manual.");
                    api.toast("Install APK gagal");
                } else if (out.includes("START_FAILED")) {
                    fpsOverlayOn = false;
                    fpsOverlayButton.textContent = "OFF";
                    fpsOverlayButton.classList.toggle("active", false);
                    fpsOverlayButton.setAttribute("aria-pressed", "false");
                    setText("fpsOverlayStatus", "Gagal membuka overlay. Pastikan izin 'Tampil di atas aplikasi lain' diizinkan.");
                    api.toast("Gagal mulai overlay");
                } else {
                    setText("fpsOverlayStatus", fpsOverlayOn ? "FPS melayang aktif di layar game." : "FPS melayang nonaktif.");
                }
            } catch (e) {
                api.toast("FPS overlay gagal: " + e);
            }
        });
    }

    const refreshButton = $("refreshToggle");
    if (refreshButton) {
        refreshButton.addEventListener("click", async () => {
            refreshOn = !refreshOn;
            renderExtraToggles();
            try {
                const out = await runScript(refreshOn ? "refresh-on" : "refresh-off");
                if (String(out).includes("PRO_REQUIRED")) {
                    refreshOn = false;
                    renderExtraToggles();
                    setText("gameModeStatus", "Refresh rate adalah fitur PRO. Aktifkan license key dulu di bagian License PRO.");
                    api.toast("Fitur PRO");
                } else {
                    setText("gameModeStatus", "Refresh rate: " + String(out).trim().split(/\s+/).pop());
                }
            } catch (e) { api.toast("Refresh gagal: " + e); }
        });
    }
    const dndButton = $("dndToggle");
    if (dndButton) {
        dndButton.addEventListener("click", async () => {
            dndOn = !dndOn;
            renderExtraToggles();
            try {
                const out = await runScript(dndOn ? "dnd-on" : "dnd-off");
                if (String(out).includes("PRO_REQUIRED")) {
                    dndOn = false;
                    renderExtraToggles();
                    setText("gameModeStatus", "Jangan ganggu adalah fitur PRO. Aktifkan license key dulu di bagian License PRO.");
                    api.toast("Fitur PRO");
                } else {
                    setText("gameModeStatus", "Jangan ganggu: " + String(out).trim().split(/\s+/).pop());
                }
            } catch (e) { api.toast("DND gagal: " + e); }
        });
    }
    const profRBtn = $("profileRefreshButton");
    if (profRBtn) profRBtn.addEventListener("click", () => { profRefresh = !profRefresh; renderExtraToggles(); saveProfile(); });
    const profDBtn = $("profileDndButton");
    if (profDBtn) profDBtn.addEventListener("click", () => { profDnd = !profDnd; renderExtraToggles(); saveProfile(); });
    const gameSelectEl = $("gameSelect");
    if (gameSelectEl) gameSelectEl.addEventListener("change", () => { loadProfile(); });
    renderExtraToggles();
    setTimeout(() => { loadProfile(); }, 1500);

    // --- NEXUS PRO license activation ---
    const licBtn = document.getElementById("licenseActivateButton");
    if (licBtn) {
        licBtn.addEventListener("click", async () => {
            const inp = document.getElementById("licenseKeyInput");
            const st = document.getElementById("licenseStatus");
            const key = inp ? inp.value.trim() : "";
            if (!key) { if (st) st.textContent = "Masukkan license key dulu."; return; }
            if (!/^NEXUS-[0-9a-fA-F]{8}-[0-9a-fA-F]{128}$/.test(key)) {
                if (st) st.textContent = "Key tidak utuh (" + key.length + "/143 karakter). Salin ulang dari pesan penjual secara utuh - jangan ketik manual, jangan copy per baris.";
                api.toast("Key terpotong / tidak utuh");
                return;
            }
            try {
                const out = await runScript("license-set", key);
                const ok = String(out).includes("LICENSE_OK");
                if (st) st.textContent = ok ? "PRO aktif. Fitur Boost terbuka." : "Key tidak valid untuk HP ini. Pastikan key dibuat dari kode device di atas.";
                api.toast(ok ? "License PRO aktif" : "License tidak valid");
            } catch (e) {
                if (st) st.textContent = "Gagal aktivasi: " + e;
            }
        });
    }

    // --- NEXUS PRO: device code ---
    async function refreshDeviceCode() {
        const el = document.getElementById("deviceCodeValue");
        try {
            const out = await runScript("device-code");
            const kv = parseKeyValues(out);
            const code = kv.DEVICE_CODE || "";
            if (el) el.textContent = code || "gagal memuat - coba lagi";
            return code;
        } catch (e) {
            if (el) el.textContent = "gagal memuat - coba lagi";
            return "";
        }
    }
    refreshDeviceCode();
    const copyBtn = document.getElementById("copyDeviceButton");
    if (copyBtn) {
        copyBtn.addEventListener("click", async () => {
            const code = await refreshDeviceCode();
            if (!code) { api.toast("Kode device belum siap"); return; }
            try {
                await navigator.clipboard.writeText(code);
                api.toast("Kode device tersalin: " + code);
            } catch (e) {
                const ta = document.createElement("textarea");
                ta.value = code; document.body.appendChild(ta);
                ta.select();
                try { document.execCommand("copy"); api.toast("Kode device tersalin: " + code); }
                catch (_) { api.toast("Salin manual: " + code); }
                ta.remove();
            }
        });
    }
    // --- NEXUS PRO: status awal ---
    (async () => {
        const st = document.getElementById("licenseStatus");
        if (!st) return;
        try {
            const out = await runScript("license-status");
            if (String(out).includes("PRO_ACTIVE")) {
                st.textContent = "PRO aktif di HP ini.";
                st.classList.add("is-pro");
            }
        } catch (e) { /* abaikan */ }
    })();
});
