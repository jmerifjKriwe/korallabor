import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push'
import { db } from './db.js'
import { dataDir } from './paths.js'

export const TOPICS = ['measurements', 'todos']

let vapid = null

function config() {
  if (vapid) return vapid
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    vapid = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  } else {
    const file = path.join(dataDir, 'vapid.json')
    if (existsSync(file)) {
      vapid = JSON.parse(readFileSync(file, 'utf8'))
    } else {
      vapid = generateVAPIDKeys()
      mkdirSync(dataDir, { recursive: true })
      writeFileSync(file, JSON.stringify(vapid, null, 2) + '\n')
    }
  }
  setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:korallabor@localhost', vapid.publicKey, vapid.privateKey)
  return vapid
}

export function publicKey() {
  return config().publicKey
}

export function normalizeTopics(topics) {
  const list = Array.isArray(topics) ? topics : TOPICS
  return TOPICS.filter((t) => list.includes(t))
}

export function subscribe({ endpoint, keys, topics }) {
  if (!endpoint || !keys?.p256dh || !keys?.auth) throw new Error('Ungültige Push-Subscription')
  const normalized = normalizeTopics(topics)
  db.prepare(`INSERT INTO push_subscriptions (endpoint, p256dh, auth, topics, last_seen)
    VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth,
      topics = excluded.topics, last_seen = datetime('now')`).run(
    endpoint,
    keys.p256dh,
    keys.auth,
    JSON.stringify(normalized)
  )
  return { endpoint, topics: normalized }
}

export function unsubscribe(endpoint) {
  const r = db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint)
  return { deleted: r.changes }
}

export function topicsFor(endpoint) {
  const row = db.prepare('SELECT topics FROM push_subscriptions WHERE endpoint = ?').get(endpoint)
  return { topics: row ? normalizeTopics(JSON.parse(row.topics || '[]')) : null }
}

export function setTopics(endpoint, topics) {
  const normalized = normalizeTopics(topics)
  const r = db
    .prepare('UPDATE push_subscriptions SET topics = ? WHERE endpoint = ?')
    .run(JSON.stringify(normalized), endpoint)
  if (!r.changes) throw new Error('Subscription nicht gefunden')
  return { endpoint, topics: normalized }
}

async function sendToRows(rows, payload) {
  config()
  let sent = 0
  let removed = 0
  for (const row of rows) {
    try {
      await sendNotification(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60 * 12 }
      )
      sent += 1
      db.prepare("UPDATE push_subscriptions SET last_seen = datetime('now') WHERE id = ?").run(row.id)
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(row.id)
        removed += 1
      } else {
        console.error('Push fehlgeschlagen:', err.statusCode || '', err.body || err.message)
      }
    }
  }
  return { sent, removed }
}

export async function sendPush({ topic, title, body, url = '/', tag }) {
  const rows = db
    .prepare('SELECT * FROM push_subscriptions')
    .all()
    .filter((row) => JSON.parse(row.topics || '[]').includes(topic))
  return sendToRows(rows, { topic, title, body, url, tag })
}

export async function sendTest(endpoint) {
  const rows = endpoint
    ? db.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?').all(endpoint)
    : db.prepare('SELECT * FROM push_subscriptions').all()
  if (endpoint && rows.length === 0) throw new Error('Subscription nicht gefunden')
  return sendToRows(rows, {
    topic: 'test',
    title: 'Korallabor Test',
    body: 'Benachrichtigungen funktionieren auf diesem Gerät.',
    url: '/einstellungen',
    tag: 'korallabor-test'
  })
}
