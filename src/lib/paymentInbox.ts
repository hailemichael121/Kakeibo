import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { AppSettings, PaymentSignal } from '@/db/db'
import { savePaymentSignal } from '@/db/paymentSignals'
import { KakeiboSmsInbox, type SmsInboxPermissionStatus } from './nativePlugins'
import { ensureReminderPermissions } from './reminders'

const NOTIF_PAYMENT_BASE = 2000

export async function checkSmsInboxPermission(): Promise<SmsInboxPermissionStatus> {
  if (Capacitor.getPlatform() !== 'android') return { readSms: false, receiveSms: false, supported: false }
  try {
    return await KakeiboSmsInbox.checkPermissions()
  } catch {
    return { readSms: false, receiveSms: false, supported: false }
  }
}

export async function requestSmsInboxPermission(): Promise<SmsInboxPermissionStatus> {
  if (Capacitor.getPlatform() !== 'android') return { readSms: false, receiveSms: false, supported: false }
  try {
    return await KakeiboSmsInbox.requestPermissions()
  } catch {
    return { readSms: false, receiveSms: false, supported: false }
  }
}

export async function syncPaymentInboxListening(settings: AppSettings): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return
  const enabled = Boolean(settings.paymentInboxBeta && settings.paymentInboxListen)
  try {
    await KakeiboSmsInbox.setListening({ enabled })
  } catch {
    // SMS plugin may be unavailable in dev shells.
  }
}

export async function ingestPaymentSms(sender: string, body: string, receivedAt?: string): Promise<PaymentSignal | null> {
  const signal = await savePaymentSignal({ sender, body, receivedAt })
  return signal
}

export async function notifyPaymentSignal(signal: PaymentSignal, settings: AppSettings): Promise<void> {
  if (!(settings.paymentInboxNotify ?? true)) return
  if (signal.direction !== 'debit' || signal.status !== 'pending') return
  if (!Capacitor.isNativePlatform()) return
  const permitted = await ensureReminderPermissions()
  if (!permitted) return
  const id = NOTIF_PAYMENT_BASE + (Math.abs(signal.id.charCodeAt(0)) % 500)
  try {
    await LocalNotifications.schedule({
      notifications: [{
        id,
        title: 'Register this in Kakeibo?',
        body: signal.summary,
        schedule: { at: new Date(Date.now() + 800) },
        extra: { route: 'add', signalId: signal.id },
      }],
    })
  } catch {
    // Notifications are best-effort.
  }
}

export function onPaymentSms(handler: (payload: { sender: string; body: string; receivedAt?: string }) => void): () => void {
  if (Capacitor.getPlatform() !== 'android') return () => {}
  let remove: (() => void) | undefined
  void KakeiboSmsInbox.addListener('smsReceived', (event) => {
    if (!event?.body) return
    handler({
      sender: event.sender ?? '',
      body: event.body,
      receivedAt: event.receivedAt,
    })
  }).then((handle) => {
    remove = () => { void handle.remove() }
  }).catch(() => {})
  return () => { remove?.() }
}