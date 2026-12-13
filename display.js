
"use strict";

/* =========================================================
   MINI ROBOCUP — AUDIENCE DISPLAY
   Compatible with the facilitator script.js data structure.
========================================================= */

const DISPLAY_KEY = "miniRoboCupDisplayData";
const CHANNEL_NAME = "miniRoboCupScoreboard";

const MISSION_LINE = "line";
const MISSION_GREEN = "green";

const TREE_POINTS = 50;

/* =========================================================
   ELEMENTS
========================================================= */

const $ = id => document.getElementById(id);

const displayMission = $("displayMission");
const displayMissionAttempt = $("displayMissionAttempt");

const displayTeamName = $("displayTeamName");
const displayPlayer1 = $("displayPlayer1");
const displayPlayer2 = $("displayPlayer2");
const displayOperator = $("displayOperator");

const displayTimer = $("displayTimer");
const displayTimerLabel = $("displayTimerLabel");
const displayRunStatus = $("displayRunStatus");
const displayRunState = $("displayRunState");

const displayPenalty = $("displayPenalty");
const displayTeamCount = $("displayTeamCount");
const displayLastUpdated = $("displayLastUpdated");

const displayResultLabel = $("displayResultLabel");
const displayMissionResult = $("displayMissionResult");

const lineLeaderboard = $("lineLeaderboard");
const greenLeaderboard = $("greenLeaderboard");
const overallLeaderboard = $("overallLeaderboard");

const winnerSection = $("winnerSection");
const winnerHeading = $("winnerHeading");
const winnerTeamName = $("winnerTeamName");
const winnerTime = $("winnerTime");

const displayFullscreenToggle = $("displayFullscreenToggle");

/* NEW: ANIMATION CONTROL ELEMENT */

const displayAnimationToggle = $("displayAnimationToggle");
const ANIMATION_STORAGE_KEY = "miniRoboCupDisplayAnimation";

/* =========================================================
   STATE
========================================================= */

let displayData = null;
let channel = null;
let timerRefreshInterval = null;

/* =========================================================
   CONNECTION
========================================================= */

try {
    channel = new BroadcastChannel(CHANNEL_NAME);

    channel.onmessage = event => {
        const message = event.data;

        if (!message) return;

        if (message.type === "scoreboard-update" && message.payload) {
            receiveData(message.payload);
        }
    };

} catch (error) {
    console.warn("BroadcastChannel is unavailable.", error);
}

/* =========================================================
   HELPERS
========================================================= */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatTime(milliseconds) {
    const total = Math.max(0, Number(milliseconds) || 0);

    const minutes = Math.floor(total / 60000);
    const seconds = Math.floor((total % 60000) / 1000);
    const hundredths = Math.floor((total % 1000) / 10);

    return (
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0") + "." +
        String(hundredths).padStart(2, "0")
    );
}

function formatSeconds(milliseconds) {
    return ((Number(milliseconds) || 0) / 1000).toFixed(2);
}

function getAdjustedTime(attempt) {
    return (
        (Number(attempt?.elapsed) || 0) +
        (Number(attempt?.penalty) || 0)
    );
}

function getCurrentMission() {
    return displayData?.currentMission === MISSION_GREEN
        ? MISSION_GREEN
        : MISSION_LINE;
}

function getMissionName(mission) {
    return mission === MISSION_GREEN
        ? "GO GREEN"
        : "LINE-FOLLOWING";
}

function getTeamById(teamId) {
    return (displayData?.teams || []).find(
        team => team.id === teamId
    ) || null;
}

function getCurrentRunTeam() {
    const run = displayData?.currentRun;

    if (run?.teamId) {
        return getTeamById(run.teamId);
    }

    return null;
}

function getCurrentTeam() {
    return getCurrentRunTeam() || displayData?.currentTeam || null;
}

function getBestLineAttempt(team) {
    if (team?.lineBest) return team.lineBest;

    const completed = (team?.lineAttempts || [])
        .filter(attempt => attempt.status === "Completed");

    if (!completed.length) return null;

    return completed.reduce((best, attempt) =>
        getAdjustedTime(attempt) < getAdjustedTime(best)
            ? attempt
            : best
    );
}

function getBestGreenAttempt(team) {
    if (team?.greenBest) return team.greenBest;

    const completed = (team?.greenAttempts || [])
        .filter(attempt => attempt.status === "Completed");

    if (!completed.length) return null;

    return completed.reduce((best, attempt) => {
        if (attempt.score > best.score) return attempt;

        if (
            attempt.score === best.score &&
            attempt.elapsed < best.elapsed
        ) {
            return attempt;
        }

        return best;
    });
}

function getElapsedTime() {
    const run = displayData?.currentRun;

    if (!run) return 0;

    if (run.running && run.startedAt) {
        return Math.max(0, Date.now() - run.startedAt);
    }

    return Math.max(0, Number(run.elapsed) || 0);
}

function getRankLabel(rank) {
    if (rank === 1) return "🥇";
    if (rank === 2) return "🥈";
    if (rank === 3) return "🥉";

    return String(rank);
}

/* =========================================================
   NEW: ANIMATION TOGGLE
========================================================= */

function applyAnimationSetting(enabled) {
    document.body.classList.toggle(
        "animations-disabled",
        !enabled
    );

    if (!displayAnimationToggle) return;

    displayAnimationToggle.textContent = enabled
        ? "✨ ANIMATION: ON"
        : "◌ ANIMATION: OFF";

    displayAnimationToggle.classList.toggle(
        "off",
        !enabled
    );

    displayAnimationToggle.setAttribute(
        "aria-pressed",
        String(enabled)
    );
}

function loadAnimationSetting() {
    const savedSetting = localStorage.getItem(
        ANIMATION_STORAGE_KEY
    );

    // Animation is ON by default.
    const enabled = savedSetting === null
        ? true
        : savedSetting === "true";

    applyAnimationSetting(enabled);
}

if (displayAnimationToggle) {
    displayAnimationToggle.addEventListener("click", () => {
        const currentlyEnabled =
            !document.body.classList.contains("animations-disabled");

        const newSetting = !currentlyEnabled;

        localStorage.setItem(
            ANIMATION_STORAGE_KEY,
            String(newSetting)
        );

        applyAnimationSetting(newSetting);
    });
}

/* =========================================================
   THEME
========================================================= */

function applyTheme() {
    if (!displayData) return;

    document.body.classList.toggle(
        "light-mode",
        displayData.theme === "light"
    );
}

/* =========================================================
   CURRENT TEAM AND MISSION
========================================================= */

function renderCurrentMatch() {
    const team = getCurrentTeam();
    const run = displayData.currentRun;
    const mission = run?.mission || getCurrentMission();

    displayMission.textContent = getMissionName(mission);

    if (!team) {
        displayTeamName.textContent = "WAITING FOR TEAM";
        displayPlayer1.textContent = "—";
        displayPlayer2.textContent = "—";
        displayOperator.textContent = "—";

        displayMissionAttempt.textContent = "ATTEMPT —";
        displayRunStatus.textContent = "WAITING";
        displayRunState.textContent = "WAITING";

        displayTimerLabel.textContent = "OFFICIAL RUN TIMER";
        displayTimer.textContent = "00:00.00";
        displayPenalty.textContent = "0.00 SEC";

        displayResultLabel.textContent =
            "CURRENT TEAM'S COMPETITION RESULT";

        displayMissionResult.textContent = "NO TEAM SELECTED";

        return;
    }

    displayTeamName.textContent = team.name || "UNNAMED TEAM";
    displayPlayer1.textContent = team.player1 || "—";
    displayPlayer2.textContent = team.player2 || "—";

    displayOperator.textContent =
        `PLAYER ${team.currentOperator || "—"}`;

    displayMissionAttempt.textContent = run
        ? `ATTEMPT ${run.attemptNumber || "—"}`
        : "NO ACTIVE ATTEMPT";

    const isRunning = Boolean(run?.running);

    displayRunStatus.textContent = isRunning
        ? "RUN IN PROGRESS"
        : "WAITING";

    displayRunState.textContent = isRunning
        ? "RUNNING"
        : "NOT RUNNING";

    displayTimerLabel.textContent =
        mission === MISSION_GREEN
            ? "GO GREEN COMPLETION TIMER"
            : "LINE-FOLLOWING RUN TIMER";

    displayTimer.textContent = formatTime(getElapsedTime());

    const penalty = mission === MISSION_LINE
        ? Number(run?.penalty) || 0
        : 0;

    displayPenalty.textContent =
        `${formatSeconds(penalty)} SEC`;

    if (mission === MISSION_LINE) {
        const best = getBestLineAttempt(team);

        displayResultLabel.textContent =
            "CURRENT TEAM'S BEST ADJUSTED TIME";

        displayMissionResult.textContent = best
            ? formatTime(getAdjustedTime(best))
            : "NO COMPLETED RUN";
    } else {
        const best = getBestGreenAttempt(team);

        displayResultLabel.textContent =
            "CURRENT TEAM'S BEST GO GREEN SCORE";

        displayMissionResult.textContent = best
            ? `${best.score} / 300 POINTS`
            : "NO SCORE RECORDED";
    }
}

/* =========================================================
   LINE-FOLLOWING LEADERBOARD
========================================================= */

function getRankedLineTeams() {
    const teams = (displayData?.teams || []).map(team => ({
        team,
        best: getBestLineAttempt(team)
    }));

    teams.sort((a, b) => {
        if (!a.best && !b.best) return 0;
        if (!a.best) return 1;
        if (!b.best) return -1;

        return getAdjustedTime(a.best) - getAdjustedTime(b.best);
    });

    return teams;
}

function renderLineLeaderboard() {
    const ranked = getRankedLineTeams();

    if (!ranked.length) {
        lineLeaderboard.innerHTML = `
            <div class="empty-state">
                Waiting for registered teams.
            </div>
        `;
        return;
    }

    let previousTime = null;
    let previousRank = 0;

    lineLeaderboard.innerHTML = ranked.map((item, index) => {
        const team = item.team;
        const best = item.best;

        let rank = "—";

        if (best) {
            const adjusted = getAdjustedTime(best);

            if (adjusted !== previousTime) {
                previousRank = index + 1;
            }

            rank = previousRank;
            previousTime = adjusted;
        }

        const attempts = team.lineAttempts || [];

        return `
            <button
                type="button"
                class="leader-row audience-team-row"
                data-team-id="${escapeHTML(team.id)}"
                title="Click to view team attempts"
            >
                <span class="rank">
                    ${best ? getRankLabel(rank) : "—"}
                </span>

                <span class="leader-team">
                    <strong>${escapeHTML(team.name)}</strong>
                    <small>${attempts.length}/3 attempts used</small>
                </span>

                <span class="leader-time">
                    ${best
                        ? formatTime(getAdjustedTime(best))
                        : "NO TIME"}
                    <small>
                        ${best
                            ? `${Number(team.linePoints) || 0} PTS`
                            : "0 PTS"}
                    </small>
                </span>
            </button>
        `;
    }).join("");
}

/* =========================================================
   GO GREEN LEADERBOARD
========================================================= */

function getRankedGreenTeams() {
    const teams = (displayData?.teams || []).map(team => ({
        team,
        best: getBestGreenAttempt(team)
    }));

    teams.sort((a, b) => {
        if (!a.best && !b.best) return 0;
        if (!a.best) return 1;
        if (!b.best) return -1;

        if (a.best.score !== b.best.score) {
            return b.best.score - a.best.score;
        }

        return a.best.elapsed - b.best.elapsed;
    });

    return teams;
}

function renderGreenLeaderboard() {
    const ranked = getRankedGreenTeams();

    if (!ranked.length) {
        greenLeaderboard.innerHTML = `
            <div class="empty-state">
                Waiting for registered teams.
            </div>
        `;
        return;
    }

    greenLeaderboard.innerHTML = ranked.map((item, index) => {
        const team = item.team;
        const best = item.best;
        const attempts = team.greenAttempts || [];

        return `
            <button
                type="button"
                class="leader-row audience-team-row"
                data-team-id="${escapeHTML(team.id)}"
                title="Click to view team attempts"
            >
                <span class="rank">
                    ${best ? getRankLabel(index + 1) : "—"}
                </span>

                <span class="leader-team">
                    <strong>${escapeHTML(team.name)}</strong>
                    <small>${attempts.length}/3 attempts used</small>
                </span>

                <span class="leader-time">
                    ${best ? `${best.score} PTS` : "NO SCORE"}
                    <small>
                        ${best
                            ? formatTime(best.elapsed)
                            : "—"}
                    </small>
                </span>
            </button>
        `;
    }).join("");
}

/* =========================================================
   OVERALL CHAMPIONSHIP LEADERBOARD
========================================================= */

function getRankedOverallTeams() {
    if (Array.isArray(displayData?.overallLeaderboard)) {
        return displayData.overallLeaderboard;
    }

    return (displayData?.teams || []).map(team => ({
        teamId: team.id,
        teamName: team.name,
        linePoints: Number(team.linePoints) || 0,
        greenPoints: Number(team.greenPoints) || 0,
        total: Number(team.totalScore) || 0,
        greenTime: getBestGreenAttempt(team)?.elapsed ?? null
    })).sort((a, b) => {
        if (a.total !== b.total) return b.total - a.total;

        if (a.greenTime === null && b.greenTime === null) return 0;
        if (a.greenTime === null) return 1;
        if (b.greenTime === null) return -1;

        return a.greenTime - b.greenTime;
    });
}

function renderOverallLeaderboard() {
    const ranked = getRankedOverallTeams();

    if (!ranked.length) {
        overallLeaderboard.innerHTML = `
            <div class="empty-state">
                Waiting for competition results.
            </div>
        `;
        return;
    }

    overallLeaderboard.innerHTML = ranked.map((item, index) => `
        <button
            type="button"
            class="leader-row audience-team-row"
            data-team-id="${escapeHTML(item.teamId)}"
            title="Click to view team attempts"
        >
            <span class="rank">
                ${getRankLabel(index + 1)}
            </span>

            <span class="leader-team">
                <strong>${escapeHTML(item.teamName)}</strong>
                <small>
                    Line ${Number(item.linePoints) || 0}
                    + Green ${Number(item.greenPoints) || 0}
                </small>
            </span>

            <span class="leader-time">
                ${Number(item.total) || 0} PTS
                <small>
                    ${item.greenTime !== null &&
                      item.greenTime !== undefined
                        ? `Go Green: ${formatTime(item.greenTime)}`
                        : "No Go Green time"}
                </small>
            </span>
        </button>
    `).join("");
}

/* =========================================================
   OVERALL LEADER ANNOUNCEMENT
========================================================= */

function renderWinner() {
    const ranked = getRankedOverallTeams();

    winnerSection.classList.remove("show");

    if (!ranked.length) return;

    const first = ranked[0];

    if (!first || !first.teamName) return;

    const hasAnyPoints = Number(first.total) > 0;

    if (!hasAnyPoints) return;

    const tied = ranked.filter(item =>
        Number(item.total) === Number(first.total)
    );

    winnerSection.classList.add("show");

    if (tied.length > 1) {
        winnerHeading.textContent = "OVERALL SCORE TIE";

        winnerTeamName.textContent = tied
            .map(item => item.teamName)
            .join("  VS  ");

        winnerTime.textContent =
            "Go Green completion time determines the tie-break.";
    } else {
        winnerHeading.textContent = "CURRENT OVERALL LEADER";
        winnerTeamName.textContent = first.teamName;

        winnerTime.textContent =
            `${Number(first.total) || 0} / 600 TOTAL POINTS`;
    }
}

/* =========================================================
   TEAM ATTEMPT DETAILS
========================================================= */

function createTeamDetailsModal() {
    let modal = $("teamDetailsModal");

    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "teamDetailsModal";

    modal.innerHTML = `
        <div class="team-details-card">
            <button
                type="button"
                class="team-details-close"
                id="closeTeamDetails"
                aria-label="Close team details"
            >×</button>

            <div class="eyebrow">TEAM PERFORMANCE</div>

            <h2 id="detailsTeamName">TEAM</h2>

            <div class="team-details-players" id="detailsPlayers"></div>

            <div class="details-summary" id="detailsSummary"></div>

            <section class="details-section">
                <h3>LINE-FOLLOWING ATTEMPTS</h3>
                <div class="team-details-table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>Attempt</th>
                                <th>Operator</th>
                                <th>Run Time</th>
                                <th>Penalty</th>
                                <th>Adjusted Time</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody id="detailsLineRows"></tbody>
                    </table>
                </div>
            </section>

            <section class="details-section">
                <h3>GO GREEN ATTEMPTS</h3>
                <div class="team-details-table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>Attempt</th>
                                <th>Operator</th>
                                <th>Run Time</th>
                                <th>Qualifying Trees</th>
                                <th>Score</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody id="detailsGreenRows"></tbody>
                    </table>
                </div>
            </section>
        </div>
    `;

    document.body.appendChild(modal);

    modal.addEventListener("click", event => {
        if (
            event.target === modal ||
            event.target.id === "closeTeamDetails"
        ) {
            modal.remove();
        }
    });

    return modal;
}

function renderAttemptRows(attempts, mission) {
    if (!attempts.length) {
        const columns = mission === MISSION_LINE ? 6 : 6;

        return `
            <tr>
                <td colspan="${columns}">
                    No attempts recorded.
                </td>
            </tr>
        `;
    }

    return attempts.map(attempt => {
        if (mission === MISSION_LINE) {
            const adjusted = getAdjustedTime(attempt);

            return `
                <tr>
                    <td>${Number(attempt.number) || "—"}</td>
                    <td>Player ${escapeHTML(attempt.operator)}</td>
                    <td>${formatTime(attempt.elapsed)}</td>
                    <td>${formatSeconds(attempt.penalty)} sec</td>
                    <td>
                        ${attempt.status === "Completed"
                            ? formatTime(adjusted)
                            : "—"}
                    </td>
                    <td>${escapeHTML(attempt.status)}</td>
                </tr>
            `;
        }

        return `
            <tr>
                <td>${Number(attempt.number) || "—"}</td>
                <td>Player ${escapeHTML(attempt.operator)}</td>
                <td>${formatTime(attempt.elapsed)}</td>
                <td>${Number(attempt.qualifyingTrees) || 0}/6</td>
                <td>${Number(attempt.score) || 0} PTS</td>
                <td>${escapeHTML(attempt.status)}</td>
            </tr>
        `;
    }).join("");
}

function showTeamAttempts(teamId) {
    const team = getTeamById(teamId);

    if (!team) return;

    createTeamDetailsModal();

    $("detailsTeamName").textContent = team.name || "UNNAMED TEAM";

    $("detailsPlayers").innerHTML = `
        <span>
            PLAYER 1:
            <strong>${escapeHTML(team.player1)}</strong>
        </span>

        <span>
            PLAYER 2:
            <strong>${escapeHTML(team.player2)}</strong>
        </span>
    `;

    const lineAttempts = team.lineAttempts || [];
    const greenAttempts = team.greenAttempts || [];

    $("detailsLineRows").innerHTML =
        renderAttemptRows(lineAttempts, MISSION_LINE);

    $("detailsGreenRows").innerHTML =
        renderAttemptRows(greenAttempts, MISSION_GREEN);

    const lineBest = getBestLineAttempt(team);
    const greenBest = getBestGreenAttempt(team);

    $("detailsSummary").innerHTML = `
        <strong>LINE-FOLLOWING POINTS:</strong>
        ${Number(team.linePoints) || 0} PTS
        <br>

        <strong>GO GREEN POINTS:</strong>
        ${Number(team.greenPoints) || 0} PTS
        <br>

        <strong>COMBINED SCORE:</strong>
        ${Number(team.totalScore) || 0} / 600 PTS
        <br>

        <strong>BEST LINE TIME:</strong>
        ${lineBest
            ? formatTime(getAdjustedTime(lineBest))
            : "No completed attempt"}
        <br>

        <strong>BEST GO GREEN SCORE:</strong>
        ${greenBest
            ? `${greenBest.score} / 300 PTS`
            : "No completed attempt"}
        <br>

        <strong>LINE ATTEMPTS:</strong>
        ${lineAttempts.length} / 3
        <br>

        <strong>GO GREEN ATTEMPTS:</strong>
        ${greenAttempts.length} / 3
    `;
}

/* =========================================================
   LEADERBOARD CLICK EVENTS
========================================================= */

document.addEventListener("click", event => {
    const button = event.target.closest(
        ".audience-team-row[data-team-id]"
    );

    if (!button) return;

    showTeamAttempts(button.dataset.teamId);
});

/* =========================================================
   OTHER INFORMATION
========================================================= */

function renderOtherInformation() {
    displayTeamCount.textContent =
        displayData?.teams?.length ?? 0;

    if (displayData?.updatedAt) {
        const date = new Date(displayData.updatedAt);

        displayLastUpdated.textContent =
            date.toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            });
    } else {
        displayLastUpdated.textContent = "—";
    }
}

/* =========================================================
   RENDER ALL
========================================================= */

function renderAll() {
    if (!displayData) return;

    applyTheme();

    renderCurrentMatch();

    renderLineLeaderboard();
    renderGreenLeaderboard();
    renderOverallLeaderboard();

    renderWinner();

    renderOtherInformation();
}

/* =========================================================
   RECEIVE DATA
========================================================= */

function receiveData(newData) {
    if (!newData || typeof newData !== "object") return;

    displayData = newData;

    renderAll();
}

/* =========================================================
   LOAD SAVED DATA
========================================================= */

function loadSavedData() {
    try {
        const saved = localStorage.getItem(DISPLAY_KEY);

        if (saved) {
            receiveData(JSON.parse(saved));
        }
    } catch (error) {
        console.error("Could not load display data:", error);
    }
}

/* =========================================================
   CROSS-TAB SYNCHRONIZATION
========================================================= */

window.addEventListener("storage", event => {
    if (event.key !== DISPLAY_KEY || !event.newValue) return;

    try {
        receiveData(JSON.parse(event.newValue));
    } catch (error) {
        console.error("Display synchronization error:", error);
    }
});

/* =========================================================
   LIVE TIMER REFRESH
========================================================= */

function refreshLiveTimer() {
    if (!displayData) return;

    const run = displayData.currentRun;

    if (!run) return;

    displayTimer.textContent = formatTime(getElapsedTime());
}

timerRefreshInterval = setInterval(refreshLiveTimer, 50);

/* =========================================================
   FULLSCREEN CONTROL
========================================================= */

function updateDisplayFullscreenButton() {
    if (!displayFullscreenToggle) return;

    const isFullscreen = Boolean(document.fullscreenElement);

    displayFullscreenToggle.textContent = isFullscreen
        ? "⛶ EXIT FULL SCREEN"
        : "⛶ FULL SCREEN";

    displayFullscreenToggle.setAttribute(
        "aria-label",
        isFullscreen
            ? "Exit fullscreen mode"
            : "Enter fullscreen mode"
    );
}

if (displayFullscreenToggle) {
    displayFullscreenToggle.addEventListener("click", async () => {
        try {
            if (document.fullscreenElement) {
                await document.exitFullscreen();
            } else {
                await document.documentElement.requestFullscreen();
            }
        } catch (error) {
            console.error("Fullscreen error:", error);

            alert(
                "Fullscreen could not be activated. " +
                "Try opening the display page directly in Chrome."
            );
        }
    });

    document.addEventListener(
        "fullscreenchange",
        updateDisplayFullscreenButton
    );

    updateDisplayFullscreenButton();
}

/* =========================================================
   INITIALIZATION
========================================================= */

loadAnimationSetting();
loadSavedData();

/* Ask the facilitator tab to send its latest display data. */
if (channel) {
    channel.postMessage({
        type: "request-display"
    });
}
