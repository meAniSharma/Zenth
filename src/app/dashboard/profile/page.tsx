'use client'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import { WeightUnit } from '@/lib/units'

const GOALS = [
  'Build Muscle',
  'Increase Strength',
  'Fat Loss & Conditioning',
  'Athletic Performance',
  'General Fitness',
]

export default function ProfilePage() {
  const [fullName, setFullName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [goal, setGoal] = useState('Build Muscle')
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg')
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const supabase = createClient()

  useEffect(() => {
    async function loadProfile() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setLoading(false); return }
      setEmail(user.email || '')

      const { data } = await supabase
        .from('profiles')
        .select('full_name, avatar_url, goal, weight_unit')
        .eq('id', user.id)
        .single()

      if (data) {
        setFullName(data.full_name || user.user_metadata?.full_name || '')
        setAvatarUrl(data.avatar_url || '')
        setGoal(data.goal || 'Build Muscle')
        setWeightUnit((data.weight_unit as WeightUnit) || 'kg')
      } else {
        setFullName(user.user_metadata?.full_name || '')
      }
      setLoading(false)
    }
    loadProfile()
  }, [])

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setStatus('')

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setSaving(false); return }

    const { error } = await supabase.from('profiles').upsert({
      id: user.id,
      full_name: fullName.trim() || null,
      avatar_url: avatarUrl.trim() || null,
      goal,
      weight_unit: weightUnit,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' })

    setSaving(false)
    if (error) setStatus(`Error: ${error.message}`)
    else setStatus('Profile saved!')
  }

  const initial = (fullName || email || 'Z').charAt(0).toUpperCase()

  return (
    <div style={{ padding: '40px 32px', maxWidth: 720, margin: '0 auto', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=DM+Sans:wght@400;500&display=swap');
        input, select { width: 100%; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 12px 14px; color: #fff; font-size: 14px; font-family: 'DM Sans', sans-serif; outline: none; }
        input:focus, select:focus { border-color: rgba(99,255,180,0.4); }
        select option { background: #111; color: #fff; }
      `}</style>

      <div style={{ marginBottom: 36 }}>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.3)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>Account</p>
        <h1 style={{ fontFamily: "'Syne',sans-serif", fontSize: 36, fontWeight: 800, color: '#fff', letterSpacing: -1 }}>Profile</h1>
      </div>

      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.35)', fontSize: 14 }}>Loading profile...</p>
      ) : (
        <form onSubmit={saveProfile} style={{
          background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 20, padding: 32, display: 'grid', gap: 22
        }}>
          {/* Avatar preview */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt="Avatar"
                style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', border: '2px solid rgba(99,255,180,0.4)' }}
              />
            ) : (
              <div style={{
                width: 64, height: 64, borderRadius: '50%',
                background: 'linear-gradient(135deg,#63ffb4,#63b4ff)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontFamily: "'Syne',sans-serif", fontSize: 24, fontWeight: 800, color: '#080808'
              }}>{initial}</div>
            )}
            <div>
              <p style={{ fontFamily: "'Syne',sans-serif", fontSize: 18, fontWeight: 700, color: '#fff' }}>{fullName || 'Zenth Athlete'}</p>
              <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)' }}>{email}</p>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.4)', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8 }}>Full Name</label>
            <input placeholder="Your name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.4)', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8 }}>Avatar Image URL (optional)</label>
            <input placeholder="https://..." value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.4)', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8 }}>Primary Goal</label>
            <select value={goal} onChange={(e) => setGoal(e.target.value)}>
              {GOALS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.4)', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8 }}>Weight Unit</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {(['kg', 'lb'] as const).map((u) => (
                <button
                  type="button"
                  key={u}
                  onClick={() => setWeightUnit(u)}
                  style={{
                    padding: '11px', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer',
                    border: `1px solid ${weightUnit === u ? 'rgba(99,255,180,0.4)' : 'rgba(255,255,255,0.08)'}`,
                    background: weightUnit === u ? 'rgba(99,255,180,0.1)' : 'rgba(255,255,255,0.03)',
                    color: weightUnit === u ? '#63ffb4' : 'rgba(255,255,255,0.5)'
                  }}
                >
                  {u === 'kg' ? 'Kilograms (kg)' : 'Pounds (lb)'}
                </button>
              ))}
            </div>
          </div>

          {status && (
            <p style={{ fontSize: 13, color: status.startsWith('Error') ? '#ff6363' : '#63ffb4' }}>{status}</p>
          )}

          <button type="submit" disabled={saving} style={{
            background: 'linear-gradient(135deg,#63ffb4,#63b4ff)', border: 'none',
            borderRadius: 12, padding: '13px 24px', fontFamily: "'Syne',sans-serif",
            fontSize: 14, fontWeight: 700, color: '#080808', cursor: 'pointer', opacity: saving ? 0.6 : 1
          }}>
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      )}
    </div>
  )
}
