
/* =========================================================
   MINI ROBOCUP — FACILITATOR CONTROL SYSTEM
   Two missions:
   1. Line-Following
   2. Go Green
========================================================= */

"use strict";

const STORAGE_KEY = "miniRoboCupScoreboardData";
const DISPLAY_KEY = "miniRoboCupDisplayData";
const CHANNEL_NAME = "miniRoboCupScoreboard";

const MAX_ATTEMPTS = 3;
const PENALTY_SECONDS = 3;
const TREE_POINTS = 50;
const MAX_TREES = 6;

const MISSION_LINE = "line";
const MISSION_GREEN = "green";

const LINE_PLACEMENT_POINTS = [300, 200, 100];

/* =========================================================
   ELEMENTS
========================================================= */

const $ = id => document.getElementById(id);

const connectionStatus = $("connectionStatus");
const mainFullscreenToggle = $("mainFullscreenToggle");
const themeToggle = $("themeToggle");
const openDisplayBtn = $("openDisplayBtn");

const teamForm = $("teamForm");
const newTeamName = $("newTeamName");
const newPlayer1 = $("newPlayer1");
const newPlayer2 = $("newPlayer2");
const teamCount = $("teamCount");

const teamSelect = $("teamSelect");
const activeTeamDetails = $("activeTeamDetails");
const missionSelect = $("missionSelect");

const runStatus = $("runStatus");
const attemptCount = $("attemptCount");
const attemptsLeft = $("attemptsLeft");
const currentAttempt = $("currentAttempt");

const runTimer = $("runTimer");
const timerLabel = $("timerLabel");
const timerHint = $("timerHint");

const startRunBtn = $("startRunBtn");
const finishRunBtn = $("finishRunBtn");
const penaltyTotal = $("penaltyTotal");
const penaltyButtons = document.querySelectorAll("[data-penalty]");

const lineMissionControls = $("lineMissionControls");
const greenMissionControls = $("greenMissionControls");

const greenTreeCount = $("greenTreeCount");
const greenTreeDisplay = $("greenTreeDisplay");
const greenScoreDisplay = $("greenScoreDisplay");

const declaredRestartBtn = $("declaredRestartBtn");
const switchOperatorBtn = $("switchOperatorBtn");

const attemptHistory = $("attemptHistory");

const lineLeaderboard = $("lineLeaderboard");
const greenLeaderboard = $("greenLeaderboard");
const overallLeaderboard = $("overallLeaderboard");

const exportBtn = $("exportBtn");
const resetAllBtn = $("resetAllBtn");

/* =========================================================
   STATE
========================================================= */

let data = loadData();
let selectedTeamId = null;
let selectedMission = MISSION_LINE;
let currentRun = null;
let timerInterval = null;

let channel = null;

try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = event => {
        if (event.data?.type === "request-display") {
            broadcastDisplay();
        }
    };
} catch (error) {
    console.warn("BroadcastChannel is unavailable.", error);
}

/* =========================================================
   DATA STRUCTURE AND MIGRATION
========================================================= */

function createEmptyMission() {
    return {
        attempts: [],
        bestTime: null,
        bestScore: null
    };
}

function normalizeTeam(team) {
    if (!team.missions) {
        const oldAttempts = Array.isArray(team.attempts)
            ? team.attempts
            : [];

        team.missions = {
            line: {
                attempts: oldAttempts,
                bestTime: null,
                bestScore: null
            },
            green: createEmptyMission()
        };
    }

    if (!team.missions.line) {
        team.missions.line = createEmptyMission();
    }

    if (!team.missions.green) {
        team.missions.green = createEmptyMission();
    }

    team.missions.line.attempts ||= [];
    team.missions.green.attempts ||= [];

    team.currentOperator ||= 1;

    delete team.attempts;

    return team;
}

function loadData() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);

        if (!saved) {
            return {
                teams: [],
                theme: "dark",
                currentMission: MISSION_LINE,
                competitionWinner: null
            };
        }

        const parsed = JSON.parse(saved);

        parsed.teams = Array.isArray(parsed.teams)
            ? parsed.teams.map(normalizeTeam)
            : [];

        parsed.theme ||= "dark";
        parsed.currentMission ||= MISSION_LINE;

        return parsed;
    } catch (error) {
        console.error("Could not load scoreboard data:", error);

        return {
            teams: [],
            theme: "dark",
            currentMission: MISSION_LINE,
            competitionWinner: null
        };
    }
}

function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function saveAndRender() {
    saveData();
    renderAll();
    broadcastDisplay();
}

/* =========================================================
   HELPERS
========================================================= */

function generateId() {
    return Date.now().toString(36) +
        Math.random().toString(36).slice(2, 8);
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function getSelectedTeam() {
    return data.teams.find(team => team.id === selectedTeamId) || null;
}

function getMissionData(team, mission = selectedMission) {
    return team.missions[mission];
}

function getMissionAttempts(team, mission = selectedMission) {
    return getMissionData(team, mission).attempts;
}

function getUsedAttempts(team, mission = selectedMission) {
    return getMissionAttempts(team, mission).length;
}

function getRemainingAttempts(team, mission = selectedMission) {
    return Math.max(0, MAX_ATTEMPTS - getUsedAttempts(team, mission));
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

function getElapsedTime() {
    if (!currentRun) return 0;

    if (currentRun.running) {
        return Date.now() - currentRun.startedAt;
    }

    return currentRun.elapsed;
}

function getAdjustedTime(attempt) {
    return (Number(attempt.elapsed) || 0) +
        (Number(attempt.penalty) || 0);
}

function getBestLineAttempt(team) {
    const completed = getMissionAttempts(team, MISSION_LINE)
        .filter(attempt => attempt.status === "Completed");

    if (!completed.length) return null;

    return completed.reduce((best, attempt) =>
        getAdjustedTime(attempt) < getAdjustedTime(best)
            ? attempt
            : best
    );
}

function getBestGreenAttempt(team) {
    const completed = getMissionAttempts(team, MISSION_GREEN)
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

function getLinePointsForRank(rank) {
    return LINE_PLACEMENT_POINTS[rank - 1] || 0;
}

/* =========================================================
   TEAM REGISTRATION
========================================================= */

teamForm.addEventListener("submit", event => {
    event.preventDefault();

    const name = newTeamName.value.trim();
    const player1 = newPlayer1.value.trim();
    const player2 = newPlayer2.value.trim();

    if (!name || !player1 || !player2) {
        alert("Please complete all team information.");
        return;
    }

    const duplicate = data.teams.some(
        team => team.name.toLowerCase() === name.toLowerCase()
    );

    if (duplicate) {
        alert("A team with that name is already registered.");
        return;
    }

    const newTeam = {
        id: generateId(),
        name,
        player1,
        player2,
        currentOperator: 1,
        missions: {
            line: createEmptyMission(),
            green: createEmptyMission()
        }
    };

    data.teams.push(newTeam);
    selectedTeamId = newTeam.id;

    teamForm.reset();

    saveAndRender();

    alert(`${name} has been successfully registered.`);
});

/* =========================================================
   TEAM SELECTION
========================================================= */

teamSelect.addEventListener("change", () => {
    if (currentRun) {
        alert("Finish or declare a restart before changing teams.");
        teamSelect.value = selectedTeamId || "";
        return;
    }

    selectedTeamId = teamSelect.value || null;
    renderAll();
    broadcastDisplay();
});

/* =========================================================
   MISSION SELECTION
========================================================= */

missionSelect.addEventListener("change", () => {
    if (currentRun) {
        alert("Finish or declare a restart before changing missions.");
        missionSelect.value = selectedMission;
        return;
    }

    selectedMission = missionSelect.value;
    data.currentMission = selectedMission;

    saveAndRender();
});

/* =========================================================
   START RUN
========================================================= */

startRunBtn.addEventListener("click", () => {
    const team = getSelectedTeam();

    if (!team) {
        alert("Please select a team first.");
        return;
    }

    if (currentRun) {
        alert("A run is already in progress.");
        return;
    }

    if (getRemainingAttempts(team) <= 0) {
        alert("This team has already used all three attempts for this mission.");
        return;
    }

    currentRun = {
        teamId: team.id,
        mission: selectedMission,
        attemptNumber: getUsedAttempts(team) + 1,
        operator: team.currentOperator,
        startedAt: Date.now(),
        elapsed: 0,
        penalty: 0,
        running: true
    };

    startTimer();
    saveAndRender();
});

/* =========================================================
   FINISH RUN
========================================================= */

finishRunBtn.addEventListener("click", () => {
    if (!currentRun) {
        alert("There is no active run to finish.");
        return;
    }

    const team = data.teams.find(
        item => item.id === currentRun.teamId
    );

    if (!team) return;

    const elapsed = getElapsedTime();
    const mission = currentRun.mission;

    const attempt = {
        number: currentRun.attemptNumber,
        operator: currentRun.operator,
        elapsed,
        penalty: mission === MISSION_LINE
            ? currentRun.penalty
            : 0,
        score: 0,
        qualifyingTrees: 0,
        status: "Completed",
        timestamp: new Date().toISOString()
    };

    if (mission === MISSION_GREEN) {
        const count = Number(greenTreeCount.value);

        if (
            !Number.isInteger(count) ||
            count < 0 ||
            count > MAX_TREES
        ) {
            alert("Enter a valid number of qualifying trees from 0 to 6.");
            return;
        }

        attempt.qualifyingTrees = count;
        attempt.score = count * TREE_POINTS;
    }

    getMissionAttempts(team, mission).push(attempt);

    currentRun = null;
    stopTimer();

    recalculateScores();
    saveAndRender();

    if (mission === MISSION_LINE) {
        alert(
            `Line-Following attempt recorded!\n\n` +
            `Team: ${team.name}\n` +
            `Run Time: ${formatTime(elapsed)}\n` +
            `Penalty: ${formatSeconds(attempt.penalty)} sec\n` +
            `Adjusted Time: ${formatTime(getAdjustedTime(attempt))}`
        );
    } else {
        alert(
            `Go Green attempt recorded!\n\n` +
            `Team: ${team.name}\n` +
            `Qualifying Trees: ${attempt.qualifyingTrees}/6\n` +
            `Score: ${attempt.score}/300\n` +
            `Completion Time: ${formatTime(elapsed)}`
        );
    }
});

/* =========================================================
   LINE-FOLLOWING PENALTIES
========================================================= */

penaltyButtons.forEach(button => {
    button.addEventListener("click", () => {
        if (
            !currentRun ||
            !currentRun.running ||
            currentRun.mission !== MISSION_LINE
        ) {
            alert("Penalties can only be added during an active Line-Following run.");
            return;
        }

        const penalty = Number(button.dataset.penalty);

        if (!Number.isFinite(penalty) || penalty <= 0) return;

        currentRun.penalty += penalty * 1000;

        renderAll();
        broadcastDisplay();
    });
});

/* =========================================================
   DECLARED RESTART
========================================================= */

declaredRestartBtn.addEventListener("click", () => {
    const team = getSelectedTeam();

    if (!team) {
        alert("Please select a team first.");
        return;
    }

    if (currentRun && currentRun.teamId !== team.id) {
        alert("The active run belongs to another team.");
        return;
    }

    if (getRemainingAttempts(team) <= 0) {
        alert("This team has no remaining attempts for this mission.");
        return;
    }

    if (!confirm(
        "Declare a ROBOT RESTART?\n\n" +
        "This consumes one attempt without adding a time penalty."
    )) return;

    const mission = currentRun
        ? currentRun.mission
        : selectedMission;

    const attemptNumber = currentRun
        ? currentRun.attemptNumber
        : getUsedAttempts(team, mission) + 1;

    const operator = currentRun
        ? currentRun.operator
        : team.currentOperator;

    const elapsed = currentRun
        ? getElapsedTime()
        : 0;

    const penalty = currentRun && mission === MISSION_LINE
        ? currentRun.penalty
        : 0;

    getMissionAttempts(team, mission).push({
        number: attemptNumber,
        operator,
        elapsed,
        penalty,
        score: 0,
        qualifyingTrees: 0,
        status: "Restarted",
        timestamp: new Date().toISOString()
    });

    if (currentRun) {
        currentRun = null;
        stopTimer();
    }

    recalculateScores();
    saveAndRender();

    alert("Restart recorded. One attempt has been consumed.");
});

/* =========================================================
   OPERATOR SWITCH
========================================================= */

switchOperatorBtn.addEventListener("click", () => {
    const team = getSelectedTeam();

    if (!team) {
        alert("Please select a team first.");
        return;
    }

    if (currentRun && currentRun.teamId !== team.id) {
        alert("The active run belongs to another team.");
        return;
    }

    const mission = currentRun
        ? currentRun.mission
        : selectedMission;

    if (getRemainingAttempts(team, mission) <= 0) {
        alert("This team has no remaining attempts for this mission.");
        return;
    }

    if (!confirm(
        "Switch the robot operator?\n\n" +
        "This consumes one attempt and returns the robot to the start."
    )) return;

    const oldOperator = team.currentOperator;

    getMissionAttempts(team, mission).push({
        number: currentRun
            ? currentRun.attemptNumber
            : getUsedAttempts(team, mission) + 1,
        operator: currentRun
            ? currentRun.operator
            : oldOperator,
        elapsed: currentRun
            ? getElapsedTime()
            : 0,
        penalty: currentRun && mission === MISSION_LINE
            ? currentRun.penalty
            : 0,
        score: 0,
        qualifyingTrees: 0,
        status: "Operator Switch",
        timestamp: new Date().toISOString()
    });

    if (currentRun) {
        currentRun = null;
        stopTimer();
    }

    team.currentOperator = oldOperator === 1 ? 2 : 1;

    recalculateScores();
    saveAndRender();

    alert(`Operator switched to Player ${team.currentOperator}.`);
});

/* =========================================================
   TIMER
========================================================= */

function startTimer() {
    stopTimer();

    timerInterval = setInterval(() => {
        renderTimer();
        broadcastDisplay();
    }, 100);
}

function stopTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

function renderTimer() {
    if (!currentRun) {
        runTimer.textContent = "00:00.00";
        return;
    }

    runTimer.textContent = formatTime(getElapsedTime());
    penaltyTotal.textContent = formatSeconds(currentRun.penalty);
}

/* =========================================================
   GO GREEN SCORE INPUT
========================================================= */

greenTreeCount.addEventListener("input", () => {
    let count = Number(greenTreeCount.value);

    if (!Number.isFinite(count)) count = 0;

    count = Math.max(0, Math.min(MAX_TREES, Math.floor(count)));

    greenTreeDisplay.textContent = `${count} / 6`;
    greenScoreDisplay.textContent = count * TREE_POINTS;
});

/* =========================================================
   LINE-FOLLOWING RANKING
========================================================= */

function getRankedLineTeams() {
    const ranked = data.teams.map(team => ({
        team,
        best: getBestLineAttempt(team)
    }));

    ranked.sort((a, b) => {
        if (!a.best && !b.best) return 0;
        if (!a.best) return 1;
        if (!b.best) return -1;

        return getAdjustedTime(a.best) - getAdjustedTime(b.best);
    });

    return ranked;
}

function getLinePlacementMap() {
    const ranked = getRankedLineTeams()
        .filter(item => item.best);

    const placements = new Map();

    let previousTime = null;
    let previousRank = 0;

    ranked.forEach((item, index) => {
        const time = getAdjustedTime(item.best);

        if (time !== previousTime) {
            previousRank = index + 1;
        }

        placements.set(item.team.id, {
            rank: previousRank,
            points: getLinePointsForRank(previousRank)
        });

        previousTime = time;
    });

    return placements;
}

/* =========================================================
   GO GREEN RANKING
========================================================= */

function getRankedGreenTeams() {
    const ranked = data.teams.map(team => ({
        team,
        best: getBestGreenAttempt(team)
    }));

    ranked.sort((a, b) => {
        if (!a.best && !b.best) return 0;
        if (!a.best) return 1;
        if (!b.best) return -1;

        if (a.best.score !== b.best.score) {
            return b.best.score - a.best.score;
        }

        return a.best.elapsed - b.best.elapsed;
    });

    return ranked;
}

/* =========================================================
   OVERALL CHAMPIONSHIP
========================================================= */

function getOverallRankedTeams() {
    const placements = getLinePlacementMap();

    return data.teams.map(team => {
        const linePlacement = placements.get(team.id);

        const linePoints = linePlacement
            ? linePlacement.points
            : 0;

        const greenBest = getBestGreenAttempt(team);
        const greenPoints = greenBest
            ? greenBest.score
            : 0;

        const total = linePoints + greenPoints;

        return {
            team,
            linePoints,
            greenPoints,
            total,
            greenTime: greenBest ? greenBest.elapsed : null
        };
    }).sort((a, b) => {
        if (a.total !== b.total) {
            return b.total - a.total;
        }

        if (a.greenTime === null && b.greenTime === null) return 0;
        if (a.greenTime === null) return 1;
        if (b.greenTime === null) return -1;

        return a.greenTime - b.greenTime;
    });
}

/* =========================================================
   RECALCULATE SCORES
========================================================= */

function recalculateScores() {
    const placements = getLinePlacementMap();

    data.teams.forEach(team => {
        const placement = placements.get(team.id);
        const greenBest = getBestGreenAttempt(team);

        team.missions.line.bestTime = getBestLineAttempt(team)
            ? getAdjustedTime(getBestLineAttempt(team))
            : null;

        team.missions.line.placementPoints = placement
            ? placement.points
            : 0;

        team.missions.green.bestScore = greenBest
            ? greenBest.score
            : 0;

        team.missions.green.bestTime = greenBest
            ? greenBest.elapsed
            : null;

        team.totalScore =
            team.missions.line.placementPoints +
            team.missions.green.bestScore;
    });
}

/* =========================================================
   LEADERBOARD RENDERING
========================================================= */

function renderLineLeaderboard() {
    const ranked = getRankedLineTeams();

    if (!ranked.length) {
        lineLeaderboard.innerHTML =
            `<div class="empty-state">No registered teams yet.</div>`;
        return;
    }

    const placements = getLinePlacementMap();

    lineLeaderboard.innerHTML = ranked.map((item, index) => {
        const team = item.team;
        const best = item.best;
        const placement = placements.get(team.id);

        return `
            <button type="button"
                class="leader-row"
                data-team-id="${escapeHTML(team.id)}">
                <span class="rank">${best ? placement.rank : "—"}</span>
                <span class="leader-team">
                    <strong>${escapeHTML(team.name)}</strong>
                    <small>${getUsedAttempts(team, MISSION_LINE)}/3 attempts</small>
                </span>
                <span class="leader-time">
                    ${best ? formatTime(getAdjustedTime(best)) : "NO TIME"}
                    <small>${best ? placement.points + " PTS" : ""}</small>
                </span>
            </button>
        `;
    }).join("");
}

function renderGreenLeaderboard() {
    const ranked = getRankedGreenTeams();

    if (!ranked.length) {
        greenLeaderboard.innerHTML =
            `<div class="empty-state">No registered teams yet.</div>`;
        return;
    }

    greenLeaderboard.innerHTML = ranked.map((item, index) => {
        const team = item.team;
        const best = item.best;

        return `
            <button type="button"
                class="leader-row"
                data-team-id="${escapeHTML(team.id)}">
                <span class="rank">${best ? index + 1 : "—"}</span>
                <span class="leader-team">
                    <strong>${escapeHTML(team.name)}</strong>
                    <small>${getUsedAttempts(team, MISSION_GREEN)}/3 attempts</small>
                </span>
                <span class="leader-time">
                    ${best ? best.score + " PTS" : "NO SCORE"}
                    <small>${best ? formatTime(best.elapsed) : ""}</small>
                </span>
            </button>
        `;
    }).join("");
}

function renderOverallLeaderboard() {
    const ranked = getOverallRankedTeams();

    if (!ranked.length) {
        overallLeaderboard.innerHTML =
            `<div class="empty-state">No registered teams yet.</div>`;
        return;
    }

    overallLeaderboard.innerHTML = ranked.map((item, index) => `
        <button type="button"
            class="leader-row"
            data-team-id="${escapeHTML(item.team.id)}">
            <span class="rank">${index + 1}</span>
            <span class="leader-team">
                <strong>${escapeHTML(item.team.name)}</strong>
                <small>Line ${item.linePoints} + Green ${item.greenPoints}</small>
            </span>
            <span class="leader-time">${item.total} PTS</span>
        </button>
    `).join("");
}

/* =========================================================
   LEADERBOARD CLICK EVENTS
========================================================= */

document.addEventListener("click", event => {
    const button = event.target.closest(".leader-row[data-team-id]");

    if (!button) return;

    if (currentRun) {
        alert("Finish or declare a restart before changing teams.");
        return;
    }

    const team = data.teams.find(
        item => item.id === button.dataset.teamId
    );

    if (!team) return;

    selectedTeamId = team.id;
    renderAll();
    broadcastDisplay();
});

/* =========================================================
   TEAM SELECTOR
========================================================= */

function renderTeamSelector() {
    teamSelect.innerHTML = `
        <option value="">Select a registered team</option>
    `;

    data.teams.forEach(team => {
        const option = document.createElement("option");

        option.value = team.id;
        option.textContent = team.name;
        option.selected = team.id === selectedTeamId;

        teamSelect.appendChild(option);
    });
}

/* =========================================================
   ACTIVE TEAM DETAILS
========================================================= */

function renderActiveTeam() {
    const team = getSelectedTeam();

    if (!team) {
        activeTeamDetails.innerHTML = `
            <div class="eyebrow">CURRENTLY SELECTED TEAM</div>
            <h2>NO TEAM SELECTED</h2>
            <p>Register a team or select one from the dropdown above.</p>
        `;
        return;
    }

    activeTeamDetails.innerHTML = `
        <div class="eyebrow">CURRENTLY SELECTED TEAM</div>
        <h2>${escapeHTML(team.name)}</h2>

        <div class="team-player-info">
            <p><strong>PLAYER 1:</strong> ${escapeHTML(team.player1)}</p>
            <p><strong>PLAYER 2:</strong> ${escapeHTML(team.player2)}</p>
            <p><strong>CURRENT OPERATOR:</strong> PLAYER ${team.currentOperator}</p>
        </div>

        <button type="button"
            class="btn btn-danger remove-team-btn"
            data-team-id="${escapeHTML(team.id)}">
            REMOVE TEAM
        </button>
    `;
}

/* =========================================================
   REMOVE TEAM
========================================================= */

activeTeamDetails.addEventListener("click", event => {
    const button = event.target.closest(".remove-team-btn");
    if (!button) return;

    if (currentRun && currentRun.teamId === button.dataset.teamId) {
        alert("You cannot remove a team with an active run.");
        return;
    }

    const team = data.teams.find(
        item => item.id === button.dataset.teamId
    );

    if (!team) return;

    if (!confirm(`Remove ${team.name} and all its competition records?`)) {
        return;
    }

    data.teams = data.teams.filter(
        item => item.id !== team.id
    );

    if (selectedTeamId === team.id) {
        selectedTeamId = null;
    }

    recalculateScores();
    saveAndRender();
});

/* =========================================================
   ATTEMPT TRACKER
========================================================= */

function renderAttemptTracker() {
    const team = getSelectedTeam();

    if (!team) {
        attemptCount.textContent = "0";
        attemptsLeft.textContent = "3";
        currentAttempt.textContent = "—";
        return;
    }

    attemptCount.textContent = getUsedAttempts(team);
    attemptsLeft.textContent = getRemainingAttempts(team);

    currentAttempt.textContent =
        currentRun && currentRun.teamId === team.id
            ? currentRun.attemptNumber
            : "—";
}

/* =========================================================
   ATTEMPT HISTORY
========================================================= */

function renderAttemptHistory() {
    const team = getSelectedTeam();

    if (!team) {
        attemptHistory.innerHTML = `
            <tr><td colspan="6" style="text-align:center">
                No attempt history available.
            </td></tr>
        `;
        return;
    }

    const attempts = getMissionAttempts(team);

    if (!attempts.length) {
        attemptHistory.innerHTML = `
            <tr><td colspan="6" style="text-align:center">
                No attempt history available for this mission.
            </td></tr>
        `;
        return;
    }

    attemptHistory.innerHTML = attempts.map(attempt => {
        const finalValue = selectedMission === MISSION_LINE
            ? attempt.status === "Completed"
                ? formatTime(getAdjustedTime(attempt))
                : "—"
            : attempt.status === "Completed"
                ? `${attempt.score} points`
                : "—";

        return `
            <tr>
                <td>${attempt.number}</td>
                <td>Player ${attempt.operator}</td>
                <td>${formatTime(attempt.elapsed)}</td>
                <td>${formatSeconds(attempt.penalty)} sec</td>
                <td>${finalValue}</td>
                <td>${escapeHTML(attempt.status)}</td>
            </tr>
        `;
    }).join("");
}

/* =========================================================
   CONTROLS AND STATUS
========================================================= */

function renderControls() {
    const team = getSelectedTeam();
    const running = Boolean(currentRun);
    const remaining = team
        ? getRemainingAttempts(team)
        : 0;

    startRunBtn.disabled = !team || running || remaining <= 0;
    finishRunBtn.disabled = !running;

    declaredRestartBtn.disabled =
        !team ||
        (running && currentRun.teamId !== team.id) ||
        remaining <= 0;

    switchOperatorBtn.disabled =
        !team ||
        (running && currentRun.teamId !== team.id) ||
        remaining <= 0;

    penaltyButtons.forEach(button => {
        button.disabled =
            !running ||
            currentRun.mission !== MISSION_LINE;
    });

    if (running) {
        runStatus.textContent = "RUNNING";
        timerHint.textContent = "Robot run in progress";
    } else if (team && remaining <= 0) {
        runStatus.textContent = "ATTEMPTS USED";
        timerHint.textContent = "No attempts remaining for this mission";
    } else {
        runStatus.textContent = "WAITING";
        timerHint.textContent = "Ready to begin";
    }

    lineMissionControls.hidden = selectedMission !== MISSION_LINE;
    greenMissionControls.hidden = selectedMission !== MISSION_GREEN;

    timerLabel.textContent = selectedMission === MISSION_LINE
        ? "LINE-FOLLOWING RUN TIMER"
        : "GO GREEN COMPLETION TIMER";
}

/* =========================================================
   THEME
========================================================= */

function applyTheme() {
    const theme = data.theme || "dark";

    document.body.classList.toggle(
        "light-mode",
        theme === "light"
    );

    themeToggle.textContent = theme === "light"
        ? "☾ DARK MODE"
        : "☀ LIGHT MODE";
}

themeToggle.addEventListener("click", () => {
    data.theme = data.theme === "dark" ? "light" : "dark";

    applyTheme();
    saveData();
    broadcastDisplay();
});

/* =========================================================
   DISPLAY DATA
========================================================= */

function createDisplayData() {
    const team = currentRun
        ? data.teams.find(item => item.id === currentRun.teamId)
        : getSelectedTeam();

    const lineRanked = getRankedLineTeams();
    const greenRanked = getRankedGreenTeams();
    const overallRanked = getOverallRankedTeams();

    return {
        version: 2,
        theme: data.theme,
        selectedMission,
        currentMission: selectedMission,

        currentRun: currentRun ? {
            teamId: currentRun.teamId,
            mission: currentRun.mission,
            attemptNumber: currentRun.attemptNumber,
            operator: currentRun.operator,
            startedAt: currentRun.startedAt,
            elapsed: getElapsedTime(),
            penalty: currentRun.penalty,
            running: currentRun.running
        } : null,

        currentTeam: team ? {
            id: team.id,
            name: team.name,
            player1: team.player1,
            player2: team.player2,
            currentOperator: team.currentOperator
        } : null,

        teams: data.teams.map(item => ({
            id: item.id,
            name: item.name,
            player1: item.player1,
            player2: item.player2,
            currentOperator: item.currentOperator,

            lineAttempts: item.missions.line.attempts,
            greenAttempts: item.missions.green.attempts,

            lineBest: getBestLineAttempt(item),
            greenBest: getBestGreenAttempt(item),

            linePoints: item.missions.line.placementPoints || 0,
            greenPoints: item.missions.green.bestScore || 0,
            totalScore: item.totalScore || 0
        })),

        lineLeaderboard: lineRanked.map(item => ({
            teamId: item.team.id,
            teamName: item.team.name,
            bestTime: item.best ? getAdjustedTime(item.best) : null
        })),

        greenLeaderboard: greenRanked.map(item => ({
            teamId: item.team.id,
            teamName: item.team.name,
            score: item.best ? item.best.score : null,
            time: item.best ? item.best.elapsed : null
        })),

        overallLeaderboard: overallRanked.map(item => ({
            teamId: item.team.id,
            teamName: item.team.name,
            linePoints: item.linePoints,
            greenPoints: item.greenPoints,
            total: item.total,
            greenTime: item.greenTime
        })),

        updatedAt: new Date().toISOString()
    };
}

function broadcastDisplay() {
    const displayData = createDisplayData();

    localStorage.setItem(
        DISPLAY_KEY,
        JSON.stringify(displayData)
    );

    if (channel) {
        channel.postMessage({
            type: "scoreboard-update",
            payload: displayData
        });
    }
}

/* =========================================================
   CSV EXPORT
========================================================= */

function exportResults() {
    const rows = [
        [
            "Team",
            "Player 1",
            "Player 2",
            "Mission",
            "Attempt",
            "Operator",
            "Run Time (ms)",
            "Penalty (ms)",
            "Adjusted Time (ms)",
            "Qualifying Trees",
            "Go Green Score",
            "Line Placement Points",
            "Overall Score",
            "Status"
        ]
    ];

    data.teams.forEach(team => {
        [MISSION_LINE, MISSION_GREEN].forEach(mission => {
            getMissionAttempts(team, mission).forEach(attempt => {
                rows.push([
                    team.name,
                    team.player1,
                    team.player2,
                    mission === MISSION_LINE
                        ? "Line-Following"
                        : "Go Green",
                    attempt.number,
                    attempt.operator,
                    attempt.elapsed,
                    attempt.penalty,
                    mission === MISSION_LINE &&
                    attempt.status === "Completed"
                        ? getAdjustedTime(attempt)
                        : "",
                    attempt.qualifyingTrees,
                    attempt.score,
                    team.missions.line.placementPoints || 0,
                    team.totalScore || 0,
                    attempt.status
                ]);
            });
        });
    });

    const csv = rows.map(row =>
        row.map(value =>
            `"${String(value ?? "").replace(/"/g, '""')}"`
        ).join(",")
    ).join("\r\n");

    const blob = new Blob([csv], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "Mini_RoboCup_Competition_Results.csv";
    link.click();

    URL.revokeObjectURL(url);
}

exportBtn.addEventListener("click", exportResults);

/* =========================================================
   RESET
========================================================= */

resetAllBtn.addEventListener("click", () => {
    if (currentRun) {
        alert("Finish or declare a restart before resetting the competition.");
        return;
    }

    if (!confirm(
        "Are you sure you want to reset ALL competition data?\n\n" +
        "This removes every team and all recorded mission results."
    )) return;

    data = {
        teams: [],
        theme: data.theme || "dark",
        currentMission: MISSION_LINE,
        competitionWinner: null
    };

    selectedTeamId = null;
    selectedMission = MISSION_LINE;

    missionSelect.value = MISSION_LINE;
    greenTreeCount.value = 0;

    recalculateScores();
    saveAndRender();
});

/* =========================================================
   FULLSCREEN
========================================================= */

mainFullscreenToggle.addEventListener("click", async () => {
    try {
        if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen();
        } else {
            await document.exitFullscreen();
        }
    } catch (error) {
        console.error("Fullscreen error:", error);
        alert("Fullscreen mode is not available in this browser.");
    }
});

document.addEventListener("fullscreenchange", () => {
    mainFullscreenToggle.textContent = document.fullscreenElement
        ? "⛶ EXIT FULL SCREEN"
        : "⛶ FULL SCREEN";
});

/* =========================================================
   AUDIENCE DISPLAY WINDOW
========================================================= */

openDisplayBtn.addEventListener("click", () => {
    window.open(
        "display.html",
        "MiniRoboCupAudienceDisplay",
        "width=1400,height=900"
    );
});

/* =========================================================
   RENDER ALL
========================================================= */

function renderAll() {
    recalculateScores();

    renderTeamSelector();
    renderActiveTeam();
    renderAttemptTracker();
    renderAttemptHistory();
    renderControls();
    renderTimer();

    renderLineLeaderboard();
    renderGreenLeaderboard();
    renderOverallLeaderboard();

    teamCount.textContent =
        `${data.teams.length} TEAM${data.teams.length === 1 ? "" : "S"}`;

    penaltyTotal.textContent = currentRun
        ? formatSeconds(currentRun.penalty)
        : "0.00";

    const count = Math.max(
        0,
        Math.min(MAX_TREES, Number(greenTreeCount.value) || 0)
    );

    greenTreeDisplay.textContent = `${count} / 6`;
    greenScoreDisplay.textContent = count * TREE_POINTS;

    missionSelect.value = selectedMission;

    applyTheme();
}

/* =========================================================
   INITIALIZATION
========================================================= */

selectedMission = data.currentMission === MISSION_GREEN
    ? MISSION_GREEN
    : MISSION_LINE;

missionSelect.value = selectedMission;

if (data.teams.length > 0) {
    selectedTeamId = data.teams[0].id;
}

recalculateScores();
renderAll();
broadcastDisplay();

if (connectionStatus) {
    connectionStatus.textContent = "● CONNECTED";
}

/* Keep display updated when the browser tab becomes active. */
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
        broadcastDisplay();
    }
});
