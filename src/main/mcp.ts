// Kleiner MCP-Server im Hauptprozess (Streamable HTTP, Antworten nur als JSON, kein Ereignisstrom). Er lauscht nur
// auf 127.0.0.1 und nimmt nur Anfragen mit dem Schlüssel an, den die App Claude Code beim Start mitgibt. Anfragen
// aus einem Browser (mit Origin) werden abgelehnt.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { randomBytes, timingSafeEqual } from 'node:crypto'

// Antwort eines Werkzeugs: Text, oder Text mit Bild (z. B. das gezeichnete Schema, damit Claude es selbst prüfen
// kann; Wunsch vom 07.11.2026 nach mehr Durchblick für Claude)
// bilder: weitere Bilder nach dem ersten (Auswertungen mit mehreren Abbildungen)
export type WerkzeugAntwort = string | { text: string; bild?: { base64: string; typ: string }; bilder?: { base64: string; typ: string }[] }
export type Werkzeug = {
  name: string
  beschreibung: string
  schema: Record<string, unknown>
  ausfuehren: (args: Record<string, unknown>) => Promise<WerkzeugAntwort>
}

export function alsInhalt(a: WerkzeugAntwort): Record<string, unknown>[] {
  if (typeof a === 'string') return [{ type: 'text', text: a }]
  return [{ type: 'text', text: a.text }, ...[...(a.bild ? [a.bild] : []), ...(a.bilder ?? [])].map((b) => ({ type: 'image', data: b.base64, mimeType: b.typ }))]
}

export type McpServer = { url: string; schluessel: string; server: Server; beenden: () => Promise<void> }

const KOERPER_MAX = 5 * 1024 * 1024

export type Nachricht = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }

function fehler(id: Nachricht['id'], code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }
}

async function leseKoerper(req: IncomingMessage): Promise<string> {
  const teile: Buffer[] = []
  let laenge = 0
  for await (const t of req) {
    laenge += (t as Buffer).length
    if (laenge > KOERPER_MAX) throw new Error('zu groß')
    teile.push(t as Buffer)
  }
  return Buffer.concat(teile).toString('utf8')
}

// Antworten auf die Anfragen des Programms (initialize, tools/list, tools/call); gleich für den Server der App (HTTP)
// und den Anschluss für die Claude-App (stdio, src/anschluss)
export function mcpAntwort(werkzeuge: Werkzeug[], anleitung: string, version: string): (n: Nachricht) => Promise<unknown> {
  return async (n: Nachricht): Promise<unknown> => {
    switch (n.method) {
      case 'initialize':
        // die vom Programm gewünschte Fassung des Protokolls; benutzt wird nur, was es in allen gibt
        return {
          protocolVersion: typeof n.params?.protocolVersion === 'string' ? n.params.protocolVersion : '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'laborbuch', version },
          instructions: anleitung
        }
      case 'ping':
        return {}
      case 'tools/list':
        return { tools: werkzeuge.map((w) => ({ name: w.name, description: w.beschreibung, inputSchema: w.schema })) }
      case 'tools/call': {
        const w = werkzeuge.find((x) => x.name === n.params?.name)
        if (!w) throw Object.assign(new Error(`Unbekanntes Werkzeug ${String(n.params?.name)}.`), { code: -32602 })
        const args = n.params?.arguments && typeof n.params.arguments === 'object' ? (n.params.arguments as Record<string, unknown>) : {}
        try {
          return { content: alsInhalt(await w.ausfuehren(args)) }
        } catch (e) {
          return { content: [{ type: 'text', text: e instanceof Error ? e.message : String(e) }], isError: true }
        }
      }
      default:
        throw Object.assign(new Error(`Methode ${String(n.method)} gibt es hier nicht.`), { code: -32601 })
    }
  }
}

// Antwort auf eine Nachricht als JSON-RPC; null bei Benachrichtigungen (ohne id), die keine Antwort brauchen
export async function mcpBeantworte(antworte: (n: Nachricht) => Promise<unknown>, n: Nachricht): Promise<unknown | null> {
  if (!n || typeof n !== 'object' || n.id === undefined || n.id === null || typeof n.method !== 'string') return null
  try {
    return { jsonrpc: '2.0', id: n.id, result: await antworte(n) }
  } catch (e) {
    return fehler(n.id, (e as { code?: number }).code ?? -32603, e instanceof Error ? e.message : String(e))
  }
}

export async function starteMcp(werkzeuge: Werkzeug[], anleitung: string, version: string): Promise<McpServer> {
  const schluessel = randomBytes(24).toString('hex')
  const erwartet = Buffer.from(`Bearer ${schluessel}`)
  let port = 0
  const antworte = mcpAntwort(werkzeuge, anleitung, version)

  const bearbeite = async (req: IncomingMessage, res: ServerResponse) => {
    const ende = (status: number, koerper?: unknown, kopf: Record<string, string> = {}) => {
      res.writeHead(status, koerper === undefined ? kopf : { 'Content-Type': 'application/json', ...kopf })
      res.end(koerper === undefined ? undefined : JSON.stringify(koerper))
    }
    if ((req.url ?? '').split('?')[0] !== '/mcp') return ende(404)
    if (req.headers.origin) return ende(403)
    if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) return ende(403)
    const auth = Buffer.from(String(req.headers.authorization ?? ''))
    if (auth.length !== erwartet.length || !timingSafeEqual(auth, erwartet)) return ende(401)
    if (req.method !== 'POST') return ende(405, undefined, { Allow: 'POST' })
    let nachrichten: Nachricht[]
    let alsListe = false
    try {
      const k = JSON.parse(await leseKoerper(req)) as Nachricht | Nachricht[]
      alsListe = Array.isArray(k)
      nachrichten = alsListe ? (k as Nachricht[]) : [k as Nachricht]
    } catch {
      return ende(400, fehler(null, -32700, 'Kein gültiges JSON.'))
    }
    const antworten: unknown[] = []
    for (const n of nachrichten) {
      // Benachrichtigungen und Antworten des Programms brauchen keine Antwort
      const a = await mcpBeantworte(antworte, n)
      if (a) antworten.push(a)
    }
    if (!antworten.length) return ende(202)
    return ende(200, alsListe ? antworten : antworten[0])
  }

  const server = createServer((req, res) => {
    bearbeite(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    })
  })
  await new Promise<void>((fertig) => server.listen(0, '127.0.0.1', fertig))
  port = (server.address() as AddressInfo).port
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    schluessel,
    server,
    beenden: () => new Promise<void>((fertig) => server.close(() => fertig()))
  }
}
