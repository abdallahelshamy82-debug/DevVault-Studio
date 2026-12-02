import dns from "dns";
import net from "net";

export class SsrfGuardError extends Error {
  public readonly statusCode: number;
  public readonly code: "SSRF_BLOCKED" | "INVALID_TARGET" | "DNS_FAILED" | "DNS_TIMEOUT";

  constructor(
    message: string,
    statusCode: number,
    code: "SSRF_BLOCKED" | "INVALID_TARGET" | "DNS_FAILED" | "DNS_TIMEOUT"
  ) {
    super(message);
    this.name = "SsrfGuardError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isCloudEnvironment(): boolean {
  return process.env.VERCEL === "1" || process.env.DEVVAULT_CLOUD_MODE === "1";
}

export function isPrivateTargetsAllowed(): boolean {
  if (isCloudEnvironment()) return false;
  return (
    process.env.ELECTRON_RUN_AS_NODE === "1" ||
    process.env.DEVVAULT_DESKTOP_MODE === "1" ||
    process.env.DEVVAULT_ALLOW_PRIVATE === "1" ||
    process.env.NODE_ENV === "development"
  );
}

// Block non-HTTP sensitive infrastructure ports
export const BLOCKED_PORTS = new Set([
  21, 22, 23, 25, 110, 135, 137, 138, 139, 143, 445, 1433, 1521, 3306, 3389,
  5432, 5900, 6379, 9200, 11211, 27017,
]);

const BLOCKED_LOCAL_HOSTNAMES = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

function isPrivateIpv4Octets(a: number, b: number, c: number): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 Loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 Link-Local / Cloud Metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true; // Multicast & Reserved
  return false;
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  if (!net.isIPv4(ip)) return null;
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return [nums[0], nums[1], nums[2], nums[3]];
}

function expandIpv6(ip: string): number[] | null {
  let raw = ip.toLowerCase();
  const lastColon = raw.lastIndexOf(":");
  if (lastColon !== -1 && raw.includes(".")) {
    const tail = raw.slice(lastColon + 1);
    const octets = parseIpv4Octets(tail);
    if (!octets) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    raw = `${raw.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dbl = raw.split("::");
  if (dbl.length > 2) return null;

  let groups: string[];
  if (dbl.length === 2) {
    const left = dbl[0] ? dbl[0].split(":") : [];
    const right = dbl[1] ? dbl[1].split(":") : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  } else {
    groups = raw.split(":");
  }

  if (groups.length !== 8) return null;
  const parsed: number[] = [];
  for (const grp of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(grp)) return null;
    parsed.push(parseInt(grp, 16));
  }
  return parsed;
}

function isPrivateIpv6(ip: string): boolean {
  const g = expandIpv6(ip);
  if (!g) return true;
  if (g.every((v) => v === 0)) return true; // ::
  if (g.slice(0, 7).every((v) => v === 0) && g[7] === 1) return true; // ::1

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (g.slice(0, 5).every((v) => v === 0) && g[5] === 0xffff) {
    return isPrivateIpv4Octets((g[6] >> 8) & 0xff, g[6] & 0xff, (g[7] >> 8) & 0xff);
  }

  // ::/96 deprecated IPv4-compatible IPv6
  if (g.slice(0, 6).every((v) => v === 0) && (g[6] !== 0 || g[7] > 1)) {
    return true;
  }

  // 64:ff9b::/96 NAT64
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return isPrivateIpv4Octets((g[6] >> 8) & 0xff, g[6] & 0xff, (g[7] >> 8) & 0xff);
  }

  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA (includes fd00:ec2::254)
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 Site-Local
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // 2001:db8::/32
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const withoutZone = ip.trim().split("%")[0]?.toLowerCase() ?? "";
  if (!withoutZone) return true;
  const ipType = net.isIP(withoutZone);
  if (ipType === 4) {
    const octets = parseIpv4Octets(withoutZone);
    return octets ? isPrivateIpv4Octets(octets[0], octets[1], octets[2]) : true;
  }
  if (ipType === 6) {
    return isPrivateIpv6(withoutZone);
  }
  return true;
}

export interface ValidatedTargetEndpoint {
  url: URL;
  pinnedIp: string;
  family: 4 | 6;
}

export async function validateAndResolveTarget(
  urlString: string,
  allowPrivate: boolean,
  dnsTimeoutMs = 3000
): Promise<ValidatedTargetEndpoint> {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    throw new SsrfGuardError("Invalid URL format. Include http:// or https://.", 400, "INVALID_TARGET");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfGuardError("Only http:// and https:// protocols are permitted.", 400, "INVALID_TARGET");
  }

  const cleanHost = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!cleanHost) {
    throw new SsrfGuardError("Target hostname is missing.", 400, "INVALID_TARGET");
  }

  if (!allowPrivate && (BLOCKED_LOCAL_HOSTNAMES.has(cleanHost) || cleanHost.endsWith(".localhost"))) {
    throw new SsrfGuardError(
      `Access to restricted hostname "${cleanHost}" is blocked by SSRF policy.`,
      403,
      "SSRF_BLOCKED"
    );
  }

  const portNum = parsed.port ? Number(parsed.port) : parsed.protocol === "https:" ? 443 : 80;
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    throw new SsrfGuardError("Invalid target port number.", 400, "INVALID_TARGET");
  }

  if (BLOCKED_PORTS.has(portNum)) {
    throw new SsrfGuardError(
      `Port ${portNum} is blocked by SSRF security policy.`,
      403,
      "SSRF_BLOCKED"
    );
  }

  const literalFamily = net.isIP(cleanHost);
  if (literalFamily === 4 || literalFamily === 6) {
    if (!allowPrivate && isPrivateOrReservedIp(cleanHost)) {
      throw new SsrfGuardError(
        `Access to private or reserved IP (${cleanHost}) is blocked by SSRF policy.`,
        403,
        "SSRF_BLOCKED"
      );
    }
    return { url: parsed, pinnedIp: cleanHost, family: literalFamily };
  }

  let timer: ReturnType<typeof setTimeout> | null = null;
  let records: dns.LookupAddress[];
  try {
    records = await Promise.race([
      dns.promises.lookup(cleanHost, { all: true, verbatim: true }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new SsrfGuardError(`DNS lookup timed out for "${cleanHost}".`, 504, "DNS_TIMEOUT"));
        }, dnsTimeoutMs);
      }),
    ]);
  } catch (err) {
    if (err instanceof SsrfGuardError) throw err;
    throw new SsrfGuardError(`DNS resolution failed for "${cleanHost}".`, 400, "DNS_FAILED");
  } finally {
    if (timer !== null) clearTimeout(timer);
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new SsrfGuardError(`No DNS A/AAAA records found for "${cleanHost}".`, 400, "DNS_FAILED");
  }

  if (!allowPrivate) {
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new SsrfGuardError(
          `Resolved IP (${rec.address}) for "${cleanHost}" falls within a restricted range.`,
          403,
          "SSRF_BLOCKED"
        );
      }
    }
  }

  const ipv4 = records.find((r) => r.family === 4);
  const chosen = ipv4 ?? records[0];
  return {
    url: parsed,
    pinnedIp: chosen.address,
    family: chosen.family === 6 ? 6 : 4,
  };
}

/**
 * Pins outbound socket connections directly to the pre-validated IP to prevent DNS rebinding.
 * Supports both single-address callbacks and Node 20 Happy Eyeballs `{ all: true }` lookups.
 */
export function createPinnedLookup(pinnedIp: string, family: 4 | 6) {
  return function pinnedLookup(
    _hostname: string,
    optionsOrCb:
      | number
      | { family?: number; all?: boolean }
      | ((err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], fam?: number) => void),
    cb?: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], fam?: number) => void
  ) {
    const callback = typeof optionsOrCb === "function" ? optionsOrCb : cb;
    const opts = typeof optionsOrCb === "object" && optionsOrCb !== null ? optionsOrCb : {};
    if (!callback) return;

    if (opts.all) {
      callback(null, [{ address: pinnedIp, family }]);
      return;
    }
    callback(null, pinnedIp, family);
  };
}
