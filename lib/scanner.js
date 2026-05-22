import http from "node:http";
import https from "node:https";
import net from "node:net";

export const DEFAULT_PORTS = [
  21, 22, 23, 25, 53, 80, 110, 135, 139, 143, 443, 445,
  993, 995, 1723, 3306, 3389, 5432, 5900, 8080, 8443, 8888, 9200
];

const HTTP_PORTS = new Set([80, 280, 300, 443, 591, 593, 800, 8008, 8080, 8081, 8443, 8888, 9000, 9090, 3000, 5000, 8000, 9443]);

export const SERVICE_NAMES = {
  20: "FTP data", 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP",
  53: "DNS", 67: "DHCP", 68: "DHCP", 69: "TFTP", 80: "HTTP",
  110: "POP3", 111: "RPC bind", 119: "NNTP", 123: "NTP", 135: "MS RPC",
  137: "NetBIOS", 138: "NetBIOS", 139: "NetBIOS", 143: "IMAP",
  161: "SNMP", 162: "SNMP trap", 179: "BGP", 389: "LDAP",
  443: "HTTPS", 445: "SMB", 465: "SMTPS", 500: "IKE", 514: "Syslog",
  515: "LPD", 587: "SMTP submission", 631: "IPP", 636: "LDAPS",
  993: "IMAPS", 995: "POP3S", 1080: "SOCKS", 1433: "SQL Server",
  1521: "Oracle", 1723: "PPTP", 1883: "MQTT", 2049: "NFS",
  2375: "Docker", 2376: "Docker TLS", 3000: "App server",
  3306: "MySQL", 3389: "RDP", 3690: "SVN", 4000: "App server",
  5000: "App server", 5432: "PostgreSQL", 5601: "Kibana",
  5672: "AMQP", 5900: "VNC", 5984: "CouchDB", 6379: "Redis",
  6443: "Kubernetes API", 6667: "IRC", 7001: "WebLogic",
  8000: "HTTP alt", 8008: "HTTP alt", 8080: "HTTP proxy",
  8081: "HTTP alt", 8443: "HTTPS alt", 8888: "HTTP alt",
  9000: "App server", 9200: "Elasticsearch", 9300: "Elasticsearch",
  9418: "Git", 10000: "Webmin", 11211: "Memcached",
  15672: "RabbitMQ UI", 27017: "MongoDB"
};

function fetchTitle(target, port, timeoutMs = 3000) {
  const isHttps = port === 443 || port === 8443 || port === 9443;
  const protocol = isHttps ? "https" : "http";
  const portInUrl = (port === 80 && !isHttps) || (port === 443 && isHttps) ? "" : `:${port}`;
  const url = `${protocol}://${target}${portInUrl}`;

  return new Promise((resolve) => {
    const client = isHttps ? https : http;
    const req = client.get(url, {
      timeout: timeoutMs,
      headers: { "User-Agent": "PortLedger/1.0", "Accept": "text/html", "Accept-Encoding": "identity" },
      rejectUnauthorized: false
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        resolve(null); return;
      }
      let data = ""; let size = 0; const maxSize = 32768;
      res.on("data", (chunk) => {
        size += chunk.length;
        if (size > maxSize) { res.destroy(); resolve(null); return; }
        data += chunk;
        if (data.includes("</title>")) {
          res.destroy();
          const match = data.match(/<title[^>]*>([^<]*)<\/title>/i);
          resolve(match ? match[1].trim().slice(0, 120) : null);
        }
      });
      res.on("end", () => {
        const match = data.match(/<title[^>]*>([^<]*)<\/title>/i);
        resolve(match ? match[1].trim().slice(0, 120) : null);
      });
    });
    req.on("error", () => resolve(null));
    req.on("timeout", () => { req.destroy(); resolve(null); });
    setTimeout(() => { req.destroy(); resolve(null); }, timeoutMs);
  });
}

// IP Range utilities
function ipToLong(ip) {
  return ip.split(".").reduce((acc, octet) => (acc << 8) + parseInt(octet, 10), 0) >>> 0;
}

function longToIp(long) {
  return [(long >>> 24) & 0xFF, (long >>> 16) & 0xFF, (long >>> 8) & 0xFF, long & 0xFF].join(".");
}

export function parseIpRange(input) {
  const clean = String(input || "").trim();
  if (!clean) throw new Error("Enter an IP range.");

  // CIDR notation: 192.168.1.0/24
  if (clean.includes("/")) {
    const [ip, prefix] = clean.split("/");
    if (!ip || !prefix) throw new Error("Invalid CIDR format. Use: 192.168.1.0/24");
    const bits = parseInt(prefix, 10);
    if (bits < 16 || bits > 30) throw new Error("CIDR prefix must be between /16 and /30.");
    const mask = 0xFFFFFFFF << (32 - bits);
    const network = ipToLong(ip) & mask;
    const broadcast = network | (~mask >>> 0);
    const ips = [];
    for (let i = network + 1; i < broadcast; i++) {
      ips.push(longToIp(i));
    }
    if (ips.length > 1024) throw new Error("Range too large. Max 1024 hosts.");
    return ips;
  }

  // Range notation: 192.168.1.1-192.168.1.50
  if (clean.includes("-")) {
    const [start, end] = clean.split("-");
    const startLong = ipToLong(start.trim());
    const endLong = ipToLong(end.trim());
    if (endLong < startLong) throw new Error("End IP must be greater than start IP.");
    if (endLong - startLong > 1023) throw new Error("Range too large. Max 1024 hosts.");
    const ips = [];
    for (let i = startLong; i <= endLong; i++) {
      ips.push(longToIp(i));
    }
    return ips;
  }

  // Single IP
  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(clean)) {
    return [clean];
  }

  throw new Error("Invalid format. Use: 192.168.1.0/24 or 192.168.1.1-192.168.1.50 or single IP");
}

export function parsePorts(input) {
  const raw = String(input || "").trim();
  if (!raw) return DEFAULT_PORTS;

  const ports = new Set();
  const chunks = raw.split(",").map((part) => part.trim()).filter(Boolean);

  for (const chunk of chunks) {
    if (/^\d+-\d+$/.test(chunk)) {
      const [start, end] = chunk.split("-").map(Number);
      if (start > end) throw new Error(`Invalid port range: ${chunk}`);
      for (let port = start; port <= end; port += 1) ports.add(assertPort(port));
    } else if (/^\d+$/.test(chunk)) {
      ports.add(assertPort(Number(chunk)));
    } else {
      throw new Error(`Invalid port entry: ${chunk}`);
    }
  }

  if (ports.size === 0) throw new Error("Add at least one port.");
  if (ports.size > 100) throw new Error("Scan at most 100 ports per request.");
  return [...ports].sort((a, b) => a - b);
}

function assertPort(port) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Port ${port} is outside the 1-65535 range.`);
  }
  return port;
}

function checkPort(target, port, timeoutMs = 1200) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (open, error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({
        port,
        open,
        service: SERVICE_NAMES[port] || "Unknown",
        latencyMs: open ? Date.now() - started : null,
        error: open ? null : error
      });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false, "timeout"));
    socket.once("error", (error) => finish(false, error.code || "closed"));
    socket.connect(port, target);
  });
}

export async function scanHost(target, ports) {
  const concurrency = 50;
  const results = [];
  let cursor = 0;

  async function worker() {
    while (cursor < ports.length) {
      const port = ports[cursor];
      cursor += 1;
      results.push(await checkPort(target, port));
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, ports.length) }, () => worker()));

  const openResults = results.filter((r) => r.open);
  for (const result of openResults) {
    if (HTTP_PORTS.has(result.port)) {
      result.title = await fetchTitle(target, result.port);
    }
  }

  return {
    target,
    ports: results.sort((a, b) => a.port - b.port),
    open: openResults.sort((a, b) => a.port - b.port)
  };
}

export async function scanRange(targets, ports) {
  const results = [];
  for (const target of targets) {
    results.push(await scanHost(target, ports));
  }
  return results;
}

export function buildDiff(previousOpenPorts, currentOpenPorts) {
  const previous = new Set(previousOpenPorts);
  const current = new Set(currentOpenPorts);
  return {
    added: currentOpenPorts.filter((port) => !previous.has(port)),
    removed: previousOpenPorts.filter((port) => !current.has(port)),
    unchanged: currentOpenPorts.filter((port) => previous.has(port))
  };
}
