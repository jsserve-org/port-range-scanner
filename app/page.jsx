"use client";

import { useEffect, useState } from "react";

function formatTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { "content-type": "application/json" },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Request failed");
  return payload;
}

function LoginScreen({ onLogin }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await requestJson("/api/unlock", {
        method: "POST",
        body: JSON.stringify({ password })
      });
      onLogin();
    } catch {
      setError("Wrong password");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Port Ledger</h1>
        <p>Password required</p>
        <form onSubmit={handleSubmit}>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoFocus
            required
          />
          {error && <span className="login-error">{error}</span>}
          <button type="submit" disabled={loading}>
            {loading ? "..." : "Enter"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function Page() {
  const [authenticated, setAuthenticated] = useState(null);
  const [range, setRange] = useState("");
  const [ports, setPorts] = useState("");
  const [currentScan, setCurrentScan] = useState(null);
  const [history, setHistory] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");

  async function checkAuth() {
    try {
      const payload = await requestJson("/api/auth");
      setAuthenticated(payload.authenticated);
      if (payload.authenticated) await loadData();
    } catch {
      setAuthenticated(false);
    }
  }

  async function loadData() {
    const payload = await requestJson("/api/history");
    setHistory(payload.history);
    setCurrentScan(payload.history[0] || null);
  }

  useEffect(() => {
    checkAuth();
  }, []);

  async function refresh() {
    setScanning(true);
    setError("");
    try {
      await requestJson("/api/scan", {
        method: "POST",
        body: JSON.stringify({ range, ports })
      });
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setScanning(false);
    }
  }

  async function logout() {
    try {
      await requestJson("/api/logout", { method: "POST" });
    } catch {}
    setAuthenticated(false);
    setHistory([]);
    setCurrentScan(null);
  }

  if (authenticated === null) {
    return (
      <div className="login-wrap">
        <div className="login-card">
          <p>Loading...</p>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return <LoginScreen onLogin={() => { setAuthenticated(true); loadData(); }} />;
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          <span className="logo">Port Ledger</span>
        </div>
        <div className="topbar-right">
          <button className="btn-logout" onClick={logout} type="button">
            Log out
          </button>
        </div>
      </header>

      {error && <div className="banner-error">{error}</div>}

      <main className="main">
        <section className="results">
          <div className="scan-bar">
            <div className="scan-fields">
              <label>
                <span>IP Range</span>
                <input
                  value={range}
                  onChange={(e) => setRange(e.target.value)}
                  placeholder="192.168.1.0/24"
                  autoComplete="off"
                />
              </label>
              <label>
                <span>Ports</span>
                <input
                  value={ports}
                  onChange={(e) => setPorts(e.target.value)}
                  placeholder="22,80,443 or leave empty"
                  autoComplete="off"
                />
              </label>
            </div>
            <button className="btn-refresh" onClick={refresh} disabled={scanning} type="button">
              {scanning ? "Scanning..." : "Scan"}
            </button>
          </div>

          {currentScan && (
            <div className="results-header">
              <h2>
                {currentScan.hosts?.reduce((acc, h) => acc + h.open.length, 0)} open ports across{" "}
                {currentScan.hosts?.filter((h) => h.open.length > 0).length} hosts
              </h2>
              <span className="meta">
                {currentScan.scannedHosts} hosts × {currentScan.scannedPorts} ports — {formatTime(currentScan.finishedAt)}
              </span>
            </div>
          )}

          {!currentScan && (
            <div className="empty">
              <p>Enter an IP range and press Scan.</p>
            </div>
          )}

          {currentScan && currentScan.hosts?.every((h) => h.open.length === 0) && (
            <div className="empty">
              <p>No open ports found across the range.</p>
            </div>
          )}

          {currentScan &&
            currentScan.hosts?.map((host) =>
              host.open.length > 0 ? (
                <div key={host.target} className="host-group">
                  <div className="host-header">{host.target}</div>
                  <div className="table-wrap">
                    <table className="port-table">
                      <thead>
                        <tr>
                          <th>Port</th>
                          <th>Service</th>
                          <th>Latency</th>
                          <th>Title</th>
                        </tr>
                      </thead>
                      <tbody>
                        {host.open.map((item) => (
                          <tr key={item.port}>
                            <td className="col-port">{item.port}</td>
                            <td className="col-service">{item.service}</td>
                            <td className="col-latency">{item.latencyMs} ms</td>
                            <td className="col-title">{item.title || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null
            )}
        </section>

        <aside className="sidebar">
          <h3>History</h3>
          <div className="history-list">
            {!history.length && <p className="empty-text">No scans yet.</p>}
            {history.map((entry) => (
              <div
                className={`history-item ${entry.id === currentScan?.id ? "active" : ""}`}
                key={entry.id}
                onClick={() => setCurrentScan(entry)}
              >
                <div className="history-top">
                  <span className="history-target">{entry.range}</span>
                  <span className="history-time">{formatTime(entry.finishedAt)}</span>
                </div>
                <div className="history-meta">
                  {entry.scannedHosts} hosts × {entry.scannedPorts} ports
                </div>
              </div>
            ))}
          </div>
        </aside>
      </main>
    </div>
  );
}
