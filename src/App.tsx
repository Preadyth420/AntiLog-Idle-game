import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { AUTOSAVE_MS, MILESTONE_THRESHOLDS } from "./game/config.ts";
import { buyFactory, buyUpgrade, buyWorker, canPrestige, performPrestige, setLastSavedAt, setTheme, tick } from "./game/actions.ts";
import {
  coinsPerSecond,
  baseWorkerOutput,
  factoryCost,
  factoryMultiplier,
  globalMultiplier,
  milestoneMultiplier,
  factoryWorkerCost,
  prestigeFloorProgress,
  prestigeBonus,
  prestigeGain,
  rawCoinsPerSecond,
  relicBonus,
  upgradeCost,
  workerCost
} from "./game/formulas.ts";
import { formatCompactGoal, formatNumber, formatPercent, formatProductionDelta, formatSeconds } from "./game/format.ts";
import { createInitialState } from "./game/state.ts";
import type { GameState, OfflineReward } from "./game/types.ts";
import { clearGameState, exportGameState, importGameState, loadGameState, saveGameState, SAVE_VERSION } from "./storage/save.ts";

export default function App() {
  const loaded = useMemo(() => loadGameState(), []);
  const [state, setState] = useState<GameState>(loaded.state);
  const [offline, setOffline] = useState<OfflineReward | null>(loaded.offline);
  const [lastSavedLabel, setLastSavedLabel] = useState("loaded");
  const [saveMessage, setSaveMessage] = useState("");
  const [formulasOpen, setFormulasOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetAnswer, setResetAnswer] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [activeJumpTier, setActiveJumpTier] = useState<number | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const stateRef = useRef(loaded.state);
  const lastTickRef = useRef(performance.now());

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = performance.now();
      const delta = (now - lastTickRef.current) / 1000;
      lastTickRef.current = now;
      setState((current) => tick(current, delta));
    }, 50);

    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setState((current) => {
        const saved = setLastSavedAt(current);
        saveGameState(saved);
        return saved;
      });
      setLastSavedLabel(new Date().toLocaleTimeString());
    }, AUTOSAVE_MS);

    return () => window.clearInterval(id);
  }, []);

  const workerPrice = workerCost(state.workers);
  const upgradePrice = upgradeCost(state.upgradeLevel);
  const nextFactoryPrice = factoryCost(state.factories);
  const nextFactoryWorkers = factoryWorkerCost(state.factories);
  const prestigeReward = prestigeGain(state.lifetimeCoins);
  const production = coinsPerSecond(state);
  const rawProduction = rawCoinsPerSecond(state);
  const preFactoryOutput = baseWorkerOutput(state);
  const prestigeMultiplier = prestigeBonus(state.prestigePoints);
  const jumpMultiplier = milestoneMultiplier(state.milestones);
  const relicMultiplier = relicBonus(state.relics);
  const activeFactoryMultiplier = state.unlocked.factories ? factoryMultiplier(state.factories) : factoryMultiplier(0);
  const totalProductionMultiplier = globalMultiplier(state);
  const workerPreviewProduction = coinsPerSecond({ ...state, workers: state.workers + 1 });
  const upgradePreviewProduction = coinsPerSecond({ ...state, upgradeLevel: state.upgradeLevel + 1 });
  const factoryPreviewProduction = coinsPerSecond({ ...state, factories: state.factories + 1, workers: Math.max(0, state.workers - nextFactoryWorkers) });
  const nextPrestigePoints = state.prestigePoints.plus(prestigeReward);
  const currentPrestigePercent = state.prestigePoints.pow(0.8).mul(100);
  const nextPrestigePercent = nextPrestigePoints.pow(0.8).mul(100);
  const prestigeProgress = prestigeFloorProgress(state.lifetimeCoins);
  const prestigeEtaSeconds = production.gt(0) ? prestigeProgress.remaining.div(production).toNumber() : Number.POSITIVE_INFINITY;
  const nextJumpTierGoal = MILESTONE_THRESHOLDS[state.milestones] ?? null;

  function persistCurrentState(message: string): GameState {
    const saved = setLastSavedAt(stateRef.current);
    saveGameState(saved);
    stateRef.current = saved;
    setState(saved);
    setLastSavedLabel(new Date().toLocaleTimeString());
    setSaveMessage(message);
    return saved;
  }

  function handleSave() {
    persistCurrentState("Saved");
  }

  function handleExportFile() {
    const saved = persistCurrentState("Save file exported");
    const blob = new Blob([exportGameState(saved)], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `antilog-idle-save-${new Date().toISOString().slice(0, 10)}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleCopySave() {
    const saved = persistCurrentState("Save copied to clipboard");
    const saveJson = exportGameState(saved);

    try {
      await navigator.clipboard.writeText(saveJson);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = saveJson;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.append(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) {
      return;
    }

    try {
      const imported = setLastSavedAt(importGameState(await file.text()));
      saveGameState(imported);
      stateRef.current = imported;
      setState(imported);
      setOffline(null);
      setLastSavedLabel(new Date().toLocaleTimeString());
      setSaveMessage("Save file imported");
    } catch {
      setSaveMessage("Import failed");
    }
  }

  function handleThemeChoice(theme: "classic" | "industrial") {
    setState((current) => {
      const themed = setTheme(current, theme);
      saveGameState(themed);
      stateRef.current = themed;
      return themed;
    });
    setLastSavedLabel(new Date().toLocaleTimeString());
    setSaveMessage(`${theme === "industrial" ? "Industrial" : "Classic"} colors selected`);
  }

  function openResetPrompt() {
    setResetAnswer("");
    setResetMessage("");
    setResetOpen(true);
  }

  function handleResetProgress() {
    if (resetAnswer.trim() !== "266") {
      setResetMessage("Not quite. Try the sum again.");
      return;
    }

    const fresh = createInitialState();
    clearGameState();
    stateRef.current = fresh;
    lastTickRef.current = performance.now();
    setState(fresh);
    setOffline(null);
    setResetOpen(false);
    setResetAnswer("");
    setSettingsOpen(false);
    setLastSavedLabel("reset");
    setSaveMessage("Progress reset");
  }

  return (
    <main className={`app-shell theme-${state.theme}`}>
      <div className="corner-actions">
        <button
          type="button"
          className={`corner-toggle ${formulasOpen ? "open" : ""}`}
          aria-expanded={formulasOpen}
          aria-controls="formula-sheet"
          onClick={() => {
            setFormulasOpen((open) => !open);
            setSettingsOpen(false);
          }}
        >
          Formulas
        </button>
        <button
          type="button"
          className={`corner-toggle ${settingsOpen ? "open" : ""}`}
          aria-expanded={settingsOpen}
          aria-controls="settings-sheet"
          onClick={() => {
            setSettingsOpen((open) => !open);
            setFormulasOpen(false);
          }}
        >
          Settings
        </button>
      </div>

      <aside id="formula-sheet" className={`formula-sheet ${formulasOpen ? "open" : ""}`} aria-hidden={!formulasOpen}>
        <div className="formula-sheet-inner">
          <p className="eyebrow">visible math</p>
          <h2>AntiLog Formulas</h2>
          <dl>
            <div>
              <dt>Coins per second</dt>
              <dd>
                <code>workers * workerPower * globalMultiplier</code>
              </dd>
            </div>
            <div>
              <dt>Worker power</dt>
              <dd>
                <code>basePower * upgradeLevel^1.25</code>
              </dd>
            </div>
            <div>
              <dt>Worker cost</dt>
              <dd>
                <code>10 * 1.17^workers</code>
              </dd>
            </div>
            <div>
              <dt>Upgrade cost</dt>
              <dd>
                <code>100 * upgradeLevel^2.2 * 1.08^upgradeLevel</code>
              </dd>
            </div>
            <div>
              <dt>Prestige gain</dt>
              <dd>
                <code>floor((lifetimeCoins / requirement)^0.5)</code>
              </dd>
            </div>
            <div>
              <dt>Prestige bonus</dt>
              <dd>
                <code>1 + prestigePoints^0.8</code>
              </dd>
            </div>
            <div>
              <dt>Softcap</dt>
              <dd>
                <code>x below cap, otherwise cap * (x / cap)^r</code>
              </dd>
            </div>
            <div>
              <dt>Offline gain</dt>
              <dd>
                <code>productionPerSecond * offlineSeconds * efficiency</code>
              </dd>
            </div>
            <div>
              <dt>Factory effect</dt>
              <dd>
                <code>globalMultiplier *= 2^factories</code>
              </dd>
            </div>
            <div>
              <dt>Factory cost</dt>
              <dd>
                <code>1e12 * 8^factories, plus consumed workers</code>
              </dd>
            </div>
          </dl>
        </div>
      </aside>

      <aside id="settings-sheet" className={`settings-sheet ${settingsOpen ? "open" : ""}`} aria-hidden={!settingsOpen}>
        <div className="settings-sheet-inner">
          <p className="eyebrow">save tools</p>
          <h2>Settings</h2>
          <div className="settings-actions">
            <div className="theme-picker" aria-label="Color theme">
              <p className="eyebrow">colors</p>
              <button type="button" className={state.theme === "classic" ? "selected" : ""} onClick={() => handleThemeChoice("classic")}>
                Classic
              </button>
              <button
                type="button"
                className={state.theme === "industrial" ? "selected" : ""}
                disabled={!state.unlocked.factories}
                onClick={() => handleThemeChoice("industrial")}
              >
                Industrial
              </button>
            </div>
            <button type="button" onClick={handleExportFile}>
              Export Save
            </button>
            <button type="button" onClick={handleCopySave}>
              Copy Save
            </button>
            <button type="button" onClick={() => importInputRef.current?.click()}>
              Import Save
            </button>
            <button type="button" className={debugOpen ? "selected" : ""} onClick={() => setDebugOpen((open) => !open)}>
              {debugOpen ? "Hide Debug" : "Show Debug"}
            </button>
          </div>
          <div className="settings-danger">
            <p className="eyebrow">danger zone</p>
            <button type="button" className="danger-button" onClick={openResetPrompt}>
              Reset Progress
            </button>
          </div>
          <input ref={importInputRef} className="save-import-input" type="file" accept="text/plain,application/json,.txt,.json" onChange={handleImportFile} />
        </div>
      </aside>

      {resetOpen ? (
        <section className="reset-modal" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <div className="reset-panel">
            <p className="eyebrow">confirm reset</p>
            <h2 id="reset-title">Reset Progress</h2>
            <p>Answer this to wipe your save: 234 + 32</p>
            <input
              type="text"
              inputMode="numeric"
              value={resetAnswer}
              aria-label="Answer to 234 plus 32"
              onChange={(event) => {
                setResetAnswer(event.target.value);
                setResetMessage("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  handleResetProgress();
                }
              }}
            />
            {resetMessage ? <p className="reset-message">{resetMessage}</p> : null}
            <div className="reset-actions">
              <button type="button" onClick={() => setResetOpen(false)}>
                Cancel
              </button>
              <button type="button" className="danger-button" onClick={handleResetProgress}>
                Reset
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {offline && offline.coins.gt(0) ? (
        <section className="offline-modal" role="dialog" aria-modal="true">
          <div className="offline-panel">
            <p className="eyebrow">offline yield</p>
            <h2>{formatNumber(offline.coins)} coins</h2>
            <p>
              {formatSeconds(offline.seconds)} at {Math.round(offline.efficiency * 100)}% efficiency
            </p>
            <button type="button" onClick={() => setOffline(null)}>
              Claim
            </button>
          </div>
        </section>
      ) : null}

      <header className="topbar">
        <div>
          <p className="eyebrow">AntiLog Idle</p>
          <h1>Industrial math, absurd scale.</h1>
        </div>
        <div className="save-cluster">
          <span>{saveMessage || `Saved ${lastSavedLabel}`}</span>
          <button type="button" onClick={handleSave}>
            Save
          </button>
        </div>
      </header>

      <section className="hero-band">
        <div className="resource-readout">
          <span>Coins</span>
          <strong>{formatNumber(state.coins)}</strong>
        </div>
        <div className="stat-strip">
          <div>
            <span>per second</span>
            <strong>{formatNumber(production)}</strong>
          </div>
          <div>
            <span>lifetime</span>
            <strong>{formatNumber(state.lifetimeCoins)}</strong>
            <em>{nextJumpTierGoal ? `Next jump tier at ${formatNumber(nextJumpTierGoal)} best lifetime` : "All jump tiers unlocked"}</em>
          </div>
          <div>
            <span>best lifetime</span>
            <strong>{formatNumber(state.lifetimeBestCoins)}</strong>
          </div>
          {state.unlocked.factories ? (
            <div>
              <span>raw output</span>
              <strong>{formatNumber(rawProduction)}</strong>
            </div>
          ) : (
            <div>
              <span>worker base</span>
              <strong>{formatNumber(preFactoryOutput)}</strong>
            </div>
          )}
          {state.unlocked.factories ? (
            <div>
              <span>factory network</span>
              <strong>x{formatNumber(activeFactoryMultiplier)}</strong>
            </div>
          ) : null}
        </div>
      </section>

      {state.unlocked.factories ? (
        <section className="factory-banner" aria-label="Factory network online">
          <span />
          <strong>FACTORY NETWORK ONLINE</strong>
          <span />
        </section>
      ) : null}

      <section className="grid">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">generators</p>
              <h2>Workers</h2>
            </div>
            <strong>{state.workers}</strong>
          </div>
          <p className="metric">Next: {formatNumber(workerPrice)} coins</p>
          <p className="impact">Production: {formatProductionDelta(production, workerPreviewProduction)}</p>
          <button type="button" disabled={state.coins.lt(workerPrice)} onClick={() => setState((current) => buyWorker(current).state)}>
            Buy Worker
          </button>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">power law</p>
              <h2>Upgrades</h2>
            </div>
            <strong>Lv {state.upgradeLevel}</strong>
          </div>
          <p className="metric">Next: {formatNumber(upgradePrice)} coins</p>
          <p className="impact">Production: {formatProductionDelta(production, upgradePreviewProduction)}</p>
          <button type="button" disabled={state.coins.lt(upgradePrice)} onClick={() => setState((current) => buyUpgrade(current).state)}>
            Upgrade
          </button>
        </article>

        {state.unlocked.factories ? (
          <article className="panel factory-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">second layer</p>
                <h2>Factories</h2>
              </div>
              <strong>{state.factories}</strong>
            </div>
            <p className="metric">Next: {formatNumber(nextFactoryPrice)} coins + {nextFactoryWorkers} workers</p>
            <p className="impact">Production: {formatProductionDelta(production, factoryPreviewProduction)}</p>
            <p className="fine-print">Factories consume workers and produce Worker Efficiency.</p>
            <button
              type="button"
              disabled={state.coins.lt(nextFactoryPrice) || state.workers < nextFactoryWorkers}
              onClick={() => setState((current) => buyFactory(current).state)}
            >
              Build Factory
            </button>
          </article>
        ) : null}

        <article className="panel milestone-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">milestones</p>
              <h2>Jump Tiers</h2>
            </div>
            <strong>{state.milestones}</strong>
          </div>
          <div className="milestone-track" aria-label="Milestone progress">
            {Array.from({ length: 7 }).map((_, index) => (
              <button
                type="button"
                key={index}
                className={`${index < state.milestones ? "active" : ""} ${index === state.milestones ? "next" : ""}`}
                aria-label={`Tier ${index + 1} unlocks at ${formatNumber(MILESTONE_THRESHOLDS[index])} best lifetime coins`}
                onBlur={() => setActiveJumpTier(null)}
                onClick={() => setActiveJumpTier((active) => (active === index ? null : index))}
                onFocus={() => setActiveJumpTier(index)}
                onMouseEnter={() => setActiveJumpTier(index)}
                onMouseLeave={() => setActiveJumpTier(null)}
              >
                <span className={`milestone-tooltip ${activeJumpTier === index ? "visible" : ""}`} role="tooltip">
                  Tier {index + 1}: {formatNumber(MILESTONE_THRESHOLDS[index])} best lifetime coins
                </span>
              </button>
            ))}
          </div>
          <div className="milestone-goals" aria-label="Jump tier lifetime goals">
            {MILESTONE_THRESHOLDS.map((threshold, index) => (
              <span key={threshold.toString()} className={index < state.milestones ? "active" : index === state.milestones ? "next" : ""}>
                {formatCompactGoal(threshold)}
              </span>
            ))}
          </div>
          <p className="metric">Multiplier: x{formatNumber(Math.pow(2, state.milestones))}</p>
          <p className="impact">
            {nextJumpTierGoal ? `Next: ${formatNumber(nextJumpTierGoal)} best lifetime coins` : "All lifetime-best tiers unlocked"}
          </p>
          <p className="fine-print">Jump tiers are permanent and tied to your best lifetime ever.</p>
        </article>

        <article className="panel prestige-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">reset layer</p>
              <h2>Prestige</h2>
            </div>
            <strong>{formatNumber(state.prestigePoints)}</strong>
          </div>
          <p className="metric">Gain now: {formatNumber(prestigeReward)} points</p>
          <p className="impact">
            Prestige bonus: {formatPercent(currentPrestigePercent)} to {formatPercent(nextPrestigePercent)}
          </p>
          <button type="button" disabled={!canPrestige(state)} onClick={() => setState((current) => performPrestige(current).state)}>
            Prestige
          </button>
        </article>
      </section>

      <section className="footer-band">
        <div>
          <span>Relics</span>
          <strong>{formatNumber(state.relics)}</strong>
        </div>
        <div>
          <span>Prestige unlocked</span>
          <strong>{state.unlocked.prestige ? "yes" : "soon"}</strong>
        </div>
        <div>
          <span>Relics unlocked</span>
          <strong>{state.unlocked.relics ? "yes" : "later"}</strong>
        </div>
      </section>

      {debugOpen ? (
        <section className="debug-panel" aria-label="Debug panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">debug</p>
              <h2>Runtime State</h2>
            </div>
            <strong>v{SAVE_VERSION}</strong>
          </div>
          <div className="debug-grid">
            <div>
              <span>Raw production</span>
              <strong>{formatNumber(rawProduction)}</strong>
            </div>
            <div>
              <span>Worker base</span>
              <strong>{formatNumber(preFactoryOutput)}</strong>
            </div>
            <div>
              <span>Total multiplier</span>
              <strong>x{formatNumber(totalProductionMultiplier)}</strong>
            </div>
            <div>
              <span>Prestige multiplier</span>
              <strong>x{formatNumber(prestigeMultiplier)}</strong>
            </div>
            <div>
              <span>Jump multiplier</span>
              <strong>x{formatNumber(jumpMultiplier)}</strong>
            </div>
            <div>
              <span>Relic multiplier</span>
              <strong>x{formatNumber(relicMultiplier)}</strong>
            </div>
            <div>
              <span>Factory multiplier</span>
              <strong>x{formatNumber(activeFactoryMultiplier)}</strong>
            </div>
            <div>
              <span>Unlock flags</span>
              <strong>
                prestige {state.unlocked.prestige ? "on" : "off"} / relics {state.unlocked.relics ? "on" : "off"} / factories{" "}
                {state.unlocked.factories ? "on" : "off"}
              </strong>
            </div>
          </div>
        </section>
      ) : null}

      <section className="prestige-progress" aria-label="Progress to next prestige floor">
        <div className="prestige-progress-copy">
          <span>Next prestige floor</span>
          <strong>
            {formatNumber(prestigeProgress.currentFloor)} to {formatNumber(prestigeProgress.nextFloor)}
          </strong>
        </div>
        <div className={`prestige-progress-track ${prestigeProgress.progress >= 0.8 ? "near-complete" : ""}`}>
          <span style={{ width: `${prestigeProgress.progress * 100}%` }} />
        </div>
        <div className="prestige-progress-copy align-right">
          <span>ETA</span>
          <strong>{formatSeconds(Math.ceil(prestigeEtaSeconds))}</strong>
        </div>
      </section>
    </main>
  );
}
