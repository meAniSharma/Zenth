'use client'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type RecentWorkout = {
  id: string
  name: string
  started_at: string
  finished_at: string | null
  volume: number
}

export default function Dashboard() {
  const [stats, setStats] = useState({ total: 0, thisWeek: 0, streak: 0, volume: 0 })
  const [recent, setRecent] = useState<RecentWorkout[]>([])
  const [starting, setStarting] = useState(false)
  const [loading, setLoading] = useState(true)
  const supabase = createClient()
  const router = useRouter()

  useEffect(() => { fetchStats() }, [])

  async function fetchStats() {
    const { data: workouts } = await supabase
      .from('workouts')
      .select('id, name, started_at, finished_at, workout_exercises(sets(weight, reps))')
      .order('started_at', { ascending: false })

    if (!workouts) { setLoading(false); return }

    const finished = workouts.filter((w: any) => w.finished_at !== null)

    // Total workouts
    const total = finished.length

    // This week
    const weekStart = new Date()
    weekStart.setDate(weekStart.getDate() - weekStart.getDay())
    weekStart.setHours(0, 0, 0, 0)
    const thisWeek = finished.filter((w: any) => new Date(w.started_at) >= weekStart).length

    // Streak — consecutive days with a workout
    const days = new Set(finished.map((w: any) => new Date(w.started_at).toDateString()))
    let streak = 0
    const today = new Date()
    for (let i = 0; i < 365; i++) {
      const d = new Date(today)
      d.setDate(today.getDate() - i)
      if (days.has(d.toDateString())) streak++
      else if (i > 0) break
    }

    // Total volume from single joined query
    let totalVolume = 0
    const recentList: RecentWorkout[] = []
    for (const w of workouts as any[]) {
      const wVol = (w.workout_exercises || []).reduce(
        (sum: number, we: any) =>
          sum + (we.sets || []).reduce((s: number, set: any) => s + (set.weight || 0) * (set.reps || 0), 0),
        0
      )
      if (w.finished_at) totalVolume += wVol
      if (recentList.length < 5) {
        recentList.push({
          id: w.id,
          name: w.name,
          started_at: w.started_at,
          finished_at: w.finished_at,
          volume: wVol,
        })
      }
    }

    setStats({ total, thisWeek, streak, volume: totalVolume })
    setRecent(recentList)
    setLoading(false)
  }

  async function handleQuickStart() {
    setStarting(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setStarting(false); return }
    const { data, error } = await supabase
      .from('workouts')
      .insert({ user_id: user.id, name: 'Quick Workout' })
      .select('id')
      .single()
    if (!error && data) {
      router.push(`/dashboard/workouts/active?id=${data.id}`)
    } else {
      setStarting(false)
    }
  }

  const statCards = [
    { label: 'Total Workouts', value: stats.total.toString(), unit: 'sessions' },
    { label: 'This Week', value: stats.thisWeek.toString(), unit: 'sessions' },
    { label: 'Current Streak', value: stats.streak.toString(), unit: 'days' },
    { label: 'Total Volume', value: stats.volume >= 1000 ? `${(stats.volume / 1000).toFixed(1)}k` : stats.volume.toString(), unit: 'kg' },
  ]

  return (
    <div style={{ padding: '40px 32px', maxWidth: 1200, margin: '0 auto' }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=DM+Sans:wght@400;500&display=swap');`}</style>

      {/* Header */}
      <div style={{ marginBottom: 40 }}>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.3)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>Welcome back</p>
        <h1 style={{ fontFamily: "'Syne',sans-serif", fontSize: 36, fontWeight: 800, color: '#fff', letterSpacing: -1 }}>Your Dashboard</h1>
      </div>

      {/* Stat Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 40 }}>
        {statCards.map((stat) => (
          <div key={stat.label} style={{
            background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 16, padding: '24px 28px'
          }}>
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 12 }}>{stat.label}</p>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span style={{ fontFamily: "'Syne',sans-serif", fontSize: 40, fontWeight: 800, color: loading ? 'rgba(255,255,255,0.1)' : '#fff' }}>
                {loading ? '—' : stat.value}
              </span>
              <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.3)' }}>{stat.unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Start */}
      <div style={{
        background: 'rgba(99,255,180,0.04)', border: '1px solid rgba(99,255,180,0.12)',
        borderRadius: 16, padding: '32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: 40, flexWrap: 'wrap', gap: 16
      }}>
        <div>
          <p style={{ fontSize: 12, color: 'rgba(99,255,180,0.6)', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 8 }}>Ready to train?</p>
          <h2 style={{ fontFamily: "'Syne',sans-serif", fontSize: 24, fontWeight: 700, color: '#fff', marginBottom: 8 }}>Start a Workout</h2>
          <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.4)' }}>Jump straight into a session or pick a program</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => router.push('/dashboard/programs')} style={{
            background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 12, padding: '14px 20px', fontFamily: "'Syne',sans-serif",
            fontSize: 14, fontWeight: 700, color: '#fff', cursor: 'pointer', whiteSpace: 'nowrap'
          }}>
            From Program
          </button>
          <button onClick={handleQuickStart} disabled={starting} style={{
            background: 'linear-gradient(135deg,#63ffb4,#63b4ff)', border: 'none',
            borderRadius: 12, padding: '14px 28px', fontFamily: "'Syne',sans-serif",
            fontSize: 14, fontWeight: 700, color: '#080808', cursor: 'pointer', whiteSpace: 'nowrap',
            opacity: starting ? 0.6 : 1
          }}>
            {starting ? 'Starting...' : '+ Quick Workout'}
          </button>
        </div>
      </div>

      {/* Recent Activity */}
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', letterSpacing: 1, textTransform: 'uppercase' }}>Recent Activity</p>
          <button onClick={() => router.push('/dashboard/workouts')} style={{
            background: 'none', border: 'none', color: '#63ffb4', fontSize: 12, cursor: 'pointer'
          }}>View all →</button>
        </div>
        {loading ? (
          <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 14 }}>Loading activity...</p>
        ) : recent.length === 0 ? (
          <div style={{
            background: 'rgba(255,255,255,0.02)', border: '1px dashed rgba(255,255,255,0.08)',
            borderRadius: 14, padding: '28px', textAlign: 'center', color: 'rgba(255,255,255,0.35)', fontSize: 14
          }}>
            No workouts logged yet. Start your first session above!
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {recent.map(w => (
              <div
                key={w.id}
                onClick={() => router.push(w.finished_at ? `/dashboard/workouts/${w.id}` : `/dashboard/workouts/active?id=${w.id}`)}
                style={{
                  background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: 14, padding: '16px 20px', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between'
                }}
              >
                <div>
                  <p style={{ fontFamily: "'Syne',sans-serif", fontSize: 15, fontWeight: 700, color: '#fff', marginBottom: 3 }}>{w.name}</p>
                  <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)' }}>
                    {new Date(w.started_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  {w.finished_at ? (
                    <p style={{ fontSize: 13, color: '#63ffb4', fontWeight: 600 }}>{w.volume.toLocaleString()} kg</p>
                  ) : (
                    <span style={{ fontSize: 11, background: 'rgba(99,255,180,0.1)', color: '#63ffb4', padding: '3px 10px', borderRadius: 20 }}>Resume →</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}