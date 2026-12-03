import { useCallback, useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { ChevronLeft, MessageSquareText, Shield, Smartphone } from 'lucide-react'
import type { AppSettings, PaymentSignal } from '@/db/db'
import { dismissPaymentSignal, linkPaymentSignalExpense, listPaymentSignals } from '@/db/paymentSignals'
import {
  checkSmsInboxPermission,
  ingestPaymentSms,
  notifyPaymentSignal,
  requestSmsInboxPermission,
  syncPaymentInboxListening,
} from '@/lib/paymentInbox'
import { Toggle } from './Toggle'

type PaymentInboxScreenProps = {
  settings: AppSettings
  onSave: (patch: Partial<AppSettings>) => Promise<void>
  onBack: () => void
  onRegisterExpense: (signal: PaymentSignal) => void
  notify: (text: string) => void
}

export function PaymentInboxScreen({ settings, onSave, onBack, onRegisterExpense, notify }: PaymentInboxScreenProps) {
  const [signals, setSignals] = useState<PaymentSignal[]>([])
  const [pasteSender, setPasteSender] = useState('Telebirr')
  const [pasteBody, setPasteBody] = useState('')
  const [smsStatus, setSmsStatus] = useState<{ supported: boolean; readSms: boolean; receiveSms: boolean }>({ supported: false, readSms: false, receiveSms: false })

  const refresh = useCallback(async () => {
    setSignals(await listPaymentSignals())
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    void checkSmsInboxPermission().then(setSmsStatus)
  }, [])

  useEffect(() => {
    void syncPaymentInboxListening(settings)
  }, [settings.paymentInboxBeta, settings.paymentInboxListen])

  async function enableBeta(enabled: boolean) {
    await onSave({ paymentInboxBeta: enabled, ...(enabled ? {} : { paymentInboxListen: false }) })
  }

  async function requestAccess() {
    const status = await requestSmsInboxPermission()
    setSmsStatus(status)
    if (status.readSms && status.receiveSms) {
      await onSave({ paymentInboxListen: true })
      notify('SMS access granted')
    } else {
      notify('SMS access was not granted')
    }
  }

  async function addPastedMessage() {
    const signal = await ingestPaymentSms(pasteSender, pasteBody)
    if (!signal) {
      notify('Could not read an amount from that message')
      return
    }
    setPasteBody('')
    await refresh()
    if (signal.status === 'pending') await notifyPaymentSignal(signal, settings)
    notify(signal.direction === 'debit' ? 'Spending signal saved' : 'Income signal noted (not added to your plan)')
  }

  async function dismiss(id: string) {
    await dismissPaymentSignal(id)
    await refresh()
  }

  const pending = signals.filter((signal) => signal.status === 'pending')
  const history = signals.filter((signal) => signal.status !== 'pending')
  const android = Capacitor.getPlatform() === 'android'

  return (
    <div className="settings-stack payment-inbox">
      <button type="button" className="button-quiet back-button" onClick={onBack}>
        <span className="back-icon"><ChevronLeft size={17} /></span> Back to Settings
      </button>

      <section className="panel settings-group payment-inbox-hero">
        <header>
          <span className="settings-icon"><MessageSquareText size={18} /></span>
          <div>
            <h2>Payment inbox <span className="beta-pill">Beta</span></h2>
            <small>Reads Telebirr, bank, M-Pesa, and SACCO SMS locally. Does not change your monthly income plan.</small>
          </div>
        </header>
        <p className="payment-inbox-note">
          <Shield size={14} /> Messages stay on this device. Review spending here, then confirm what belongs in Kakeibo.
        </p>
        <div className="settings-row"><span>Enable payment inbox</span><Toggle checked={Boolean(settings.paymentInboxBeta)} onChange={(v) => void enableBeta(v)} /></div>
        {settings.paymentInboxBeta && <>
          <div className="settings-row"><span>Notify on spending SMS</span><Toggle checked={settings.paymentInboxNotify ?? true} onChange={(v) => void onSave({ paymentInboxNotify: v })} /></div>
          {android && <div className="payment-inbox-access panel-inset">
            <div className="payment-inbox-access-head"><Smartphone size={16} /><div><b>SMS access</b><small>{smsStatus.readSms && smsStatus.receiveSms ? 'Listening for new messages' : 'Needed to watch Telebirr and bank texts'}</small></div></div>
            <button type="button" className="button-primary" onClick={() => void requestAccess()}>
              {smsStatus.readSms && smsStatus.receiveSms ? 'SMS access granted' : 'Allow SMS access'}
            </button>
          </div>}
          {!android && <p className="payment-inbox-note">On web or desktop, paste a sample SMS below. Android listens automatically after you allow access.</p>}
          <label className="form-field">Sender <input value={pasteSender} onChange={(event) => setPasteSender(event.target.value)} placeholder="Telebirr, CBE, 127…" /></label>
          <label className="form-field">Paste SMS <textarea rows={3} value={pasteBody} onChange={(event) => setPasteBody(event.target.value)} placeholder="Paste a debit alert to test the parser" /></label>
          <button type="button" className="button-quiet" disabled={!pasteBody.trim()} onClick={() => void addPastedMessage()}>Test this message</button>
        </>}
      </section>

      {settings.paymentInboxBeta && <>
        <section className="panel settings-group">
          <span className="overline">NEEDS YOUR CHOICE</span>
          <h3>Pending spending ({pending.length})</h3>
          {pending.length === 0
            ? <p className="payment-inbox-empty">No spending texts waiting. Auto-registration is coming later — for now you confirm each one.</p>
            : pending.map((signal) => (
              <article key={signal.id} className="payment-signal-card">
                <div><b>{signal.providerLabel}</b><small>{new Date(signal.receivedAt).toLocaleString()}</small></div>
                <p>{signal.summary}</p>
                <p className="payment-signal-body">{signal.body}</p>
                <div className="payment-signal-actions">
                  <button type="button" className="button-primary" onClick={() => onRegisterExpense(signal)}>Register expense</button>
                  <button type="button" className="button-quiet" onClick={() => void dismiss(signal.id)}>Not now</button>
                </div>
              </article>
            ))}
        </section>

        {history.length > 0 && <section className="panel settings-group">
          <span className="overline">ARCHIVE</span>
          <h3>Earlier signals</h3>
          {history.map((signal) => (
            <article key={signal.id} className="payment-signal-card muted">
              <div><b>{signal.providerLabel}</b><small>{signal.status}</small></div>
              <p>{signal.summary}</p>
              {signal.status === 'registered' && signal.expenseId && <small>Linked to an expense</small>}
            </article>
          ))}
        </section>}
      </>}
    </div>
  )
}

export async function markSignalRegistered(signalId: string, expenseId: string): Promise<void> {
  await linkPaymentSignalExpense(signalId, expenseId)
}