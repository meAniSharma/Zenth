'use client'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { ProgramRow, ProgramExerciseRow, startWorkoutFromProgramDay } from '@/lib/programs'

type Exercise = { id: string; name: string; muscle_group: string; equipment: string }

type DraftExercise = {
  exercise: Exercise
  day_label: string
  target_sets: number
  target_reps: string
}

const STARTER_TEMPLATES = [
  {
    name: 'Push / Pull / Legs',
    description: 'Classic 3-day hypertrophy split targeting all major muscle groups.',
    days_per_week: 3,
    days: [
      { label: 'Push', keywords: ['bench press', 'shoulder press', 'incline', 'tricep', 'lateral raise'] },
      { label: 'Pull', keywords: ['deadlift', 'pull-up', 'pull up', 'row', 'bicep curl', 'face pull'] },
      { label: 'Legs', keywords: ['squat', 'romanian', 'leg press', 'calf', 'lunge'] },
    ],
  },
  {
    name: 'Upper / Lower',
    description: 'Balanced 4-day strength and muscle building split.',
    days_per_week: 4,
    days: [
      { label: 'Upper', keywords: ['bench press', 'row', 'shoulder press', 'pull', 'curl'] },
      { label: 'Lower', keywords: ['squat', 'deadlift', 'leg press', 'leg curl', 'calf'] },
    ],
  },
  {
    name: 'Full Body 3x',
    description: 'Three full-body sessions per week built around compound lifts.',
    days_per_week: 3,
    days: [
      { label: 'Full Body A', keywords: ['squat', 'bench press', 'row', 'shoulder press', 'plank'] },
      { label: 'Full Body B', keywords: ['deadlift', 'incline', 'pull', 'lunge', 'curl'] },
    ],
  },
]

export default function Programs() {
  const [programs, setPrograms] = useState<ProgramRow[]>([])
  const [allExercises, setAllExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [startingId, setStartingId] = useState<string | null>(null)
  const [error, setError] = useState('')

  // Create modal state
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [daysPerWeek, setDaysPerWeek] = useState(3)
  const [activeDayLabel, setActiveDayLabel] = useState('Day 1')
  const [draftExercises, setDraftExercises] = useState<DraftExercise[]>([])
  const [search, setSearch] = useState('')

  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    fetchData()
  }, [])

  async function fetchData() {
    setLoading(true)
    const [{ data: progData, error: progErr }, { data: exData }] = await Promise.all([
      supabase
        .from('programs')
        .select('id, name, description, days_per_week, is_active, created_at, program_exercises(id, day_label, order_index, target_sets, target_reps, exercise:exercises(id, name, muscle_group, equipment))')
        .order('created_at', { ascending: false }),
      supabase.from('exercises').select('*').order('muscle_group'),
    ])

    if (progErr) {
      setError('Programs table not found yet. Run the SQL migration in Supabase first.')
    } else {
      setError('')
    }
    setPrograms((progData as unknown as ProgramRow[]) || [])
    setAllExercises(exData || [])
    setLoading(false)
  }

  function addDraftExercise(ex: Exercise) {
    setDraftExercises((prev) => [
      ...prev,
      { exercise: ex, day_label: activeDayLabel.trim() || 'Day 1', target_sets: 3, target_reps: '8-12' },
    ])
  }

  function removeDraftExercise(idx: number) {
    setDraftExercises((prev) => prev.filter((_, i) => i !== idx))
  }

  async function createProgram() {
    if (!name.trim() || draftExercises.length === 0) return
    setSaving(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setSaving(false); return }

    const { data: prog, error: progErr } = await supabase
      .from('programs')
      .insert({
        user_id: user.id,
        name: name.trim(),
        description: description.trim() || null,
        days_per_week: daysPerWeek,
        is_active: programs.length === 0,
      })
      .select()
      .single()

    if (progErr || !prog) {
      setError(progErr?.message || 'Failed to create program')
      setSaving(false)
      return
    }

    const rows = draftExercises.map((d, idx) => ({
      program_id: prog.id,
      exercise_id: d.exercise.id,
      day_label: d.day_label,
      order_index: idx,
      target_sets: d.target_sets,
      target_reps: d.target_reps,
    }))

    await supabase.from('program_exercises').insert(rows)

    setName('')
    setDescription('')
    setDaysPerWeek(3)
    setActiveDayLabel('Day 1')
    setDraftExercises([])
    setShowModal(false)
    setSaving(false)
    fetchData()
  }

  async function useStarterTemplate(tpl: (typeof STARTER_TEMPLATES)[number]) {
    setSaving(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setSaving(false); return }

    const { data: prog, error: progErr } = await supabase
      .from('programs')
      .insert({
        user_id: user.id,
        name: tpl.name,
        description: tpl.description,
        days_per_week: tpl.days_per_week,
        is_active: programs.length === 0,
      })
      .select()
      .single()

    if (progErr || !prog) {
      setError(progErr?.message || 'Failed to create starter program')
      setSaving(false)
      return
    }

    const rows: Array<{
      program_id: string
      exercise_id: string
      day_label: string
      order_index: number
      target_sets: number
      target_reps: string
    }> = []

    let order = 0
    for (const day of tpl.days) {
      const matchedIds = new Set<string>()
      for (const kw of day.keywords) {
        const match = allExercises.find(
          (ex) => ex.name.toLowerCase().includes(kw) && !matchedIds.has(ex.id)
        )
        if (match) {
          matchedIds.add(match.id)
          rows.push({
            program_id: prog.id,
            exercise_id: match.id,
            day_label: day.label,
            order_index: order++,
            target_sets: 3,
            target_reps: '8-12',
          })
        }
      }
    }

    if (rows.length > 0) {
      await supabase.from('program_exercises').insert(rows)
    }

    setSaving(false)
    fetchData()
  }

  async function toggleFollow(programId: string) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    await supabase.from('programs').update({ is_active: false }).eq('user_id', user.id)
    await supabase.from('programs').update({ is_active: true }).eq('id', programId)
    setPrograms((prev) => prev.map((p) => ({ ...p, is_active: p.id === programId })))
  }

  async function deleteProgram(programId: string) {
    await supabase.from('programs').delete().eq('id', programId)
    setPrograms((prev) => prev.filter((p) => p.id !== programId))
  }

  async function handleStartDay(program: ProgramRow, dayLabel: string, dayExercises: ProgramExerciseRow[]) {
    setStartingId(`${program.id}-${dayLabel}`)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setStartingId(null); return }

    const workoutId = await startWorkoutFromProgramDay(
      supabase,
      user.id,
      `${program.name} — ${dayLabel}`,
      dayExercises
    )
    if (workoutId) {
      router.push(`/dashboard/workouts/active?id=${workoutId}`)
    } else {
      setStartingId(null)
    }
  }

  function groupByDay(list: ProgramExerciseRow[]) {
    const map: Record<string, ProgramExerciseRow[]> = {}
    for (const item of [...list].sort((a, b) => a.order_index - b.order_index)) {
      if (!map[item.day_label]) map[item.day_label] = []
      map[item.day_label].push(item)
    }
    return Object.entries(map)
  }

  const filteredExercises = allExercises.filter((e) =>
    e.name.toLowerCase().includes(search.toLowerCase()) ||
    e.muscle_group.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div style={{ padding: '40px 32px', maxWidth: 1200, margin: '0 auto', fontFamily: "'DM Sans', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@700;800&family=DM+Sans:wght@400;500&display=swap');
        input, textarea { width: 100%; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 10px; padding: 11px 14px; color: #fff; font-size: 14px; font-family: 'DM Sans', sans-serif; outline: none; }
        input:focus, textarea:focus { border-color: rgba(99,255,180,0.4); }
        input::placeholder, textarea::placeholder { color: rgba(255,255,255,0.25); }
      `}</style>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 40, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.3)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 8 }}>Structured Training</p>
          <h1 style={{ fontFamily: "'Syne',sans-serif", fontSize: 36, fontWeight: 800, color: '#fff', letterSpacing: -1 }}>Programs</h1>
        </div>
        <button onClick={() => setShowModal(true)} style={{
          background: 'linear-gradient(135deg,#63ffb4,#63b4ff)', border: 'none',
          borderRadius: 12, padding: '12px 24px', fontFamily: "'Syne',sans-serif",
          fontSize: 14, fontWeight: 700, color: '#080808', cursor: 'pointer'
        }}>+ Create Program</button>
      </div>

      {error && (
        <div style={{
          background: 'rgba(255,99,99,0.08)', border: '1px solid rgba(255,99,99,0.25)',
          borderRadius: 12, padding: '14px 18px', color: '#ff8a8a', fontSize: 13, marginBottom: 24
        }}>
          {error}
        </div>
      )}

      {/* Saved Programs */}
      {loading ? (
        <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 14 }}>Loading programs...</p>
      ) : programs.length > 0 ? (
        <div style={{ display: 'grid', gap: 20, marginBottom: 48 }}>
          {programs.map((prog) => {
            const days = groupByDay(prog.program_exercises || [])
            return (
              <div key={prog.id} style={{
                background: 'rgba(255,255,255,0.03)',
                border: `1px solid ${prog.is_active ? 'rgba(99,255,180,0.3)' : 'rgba(255,255,255,0.08)'}`,
                borderRadius: 20, padding: 28
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                      <h2 style={{ fontFamily: "'Syne',sans-serif", fontSize: 22, fontWeight: 800, color: '#fff' }}>{prog.name}</h2>
                      {prog.is_active && (
                        <span style={{
                          fontSize: 11, color: '#63ffb4', background: 'rgba(99,255,180,0.1)',
                          border: '1px solid rgba(99,255,180,0.25)', padding: '3px 10px', borderRadius: 20
                        }}>Following</span>
                      )}
                      <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)' }}>{prog.days_per_week} days/wk</span>
                    </div>
                    {prog.description && (
                      <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.45)' }}>{prog.description}</p>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {!prog.is_active && (
                      <button onClick={() => toggleFollow(prog.id)} style={{
                        background: 'rgba(99,255,180,0.08)', border: '1px solid rgba(99,255,180,0.2)',
                        borderRadius: 8, padding: '8px 14px', color: '#63ffb4', fontSize: 12, fontWeight: 500, cursor: 'pointer'
                      }}>Follow</button>
                    )}
                    <button onClick={() => deleteProgram(prog.id)} style={{
                      background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: 8, padding: '8px 14px', color: 'rgba(255,255,255,0.4)', fontSize: 12, cursor: 'pointer'
                    }}>Delete</button>
                  </div>
                </div>

                {/* Days */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                  {days.map(([dayLabel, exList]) => {
                    const key = `${prog.id}-${dayLabel}`
                    return (
                      <div key={dayLabel} style={{
                        background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)',
                        borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', justifyContent: 'space-between'
                      }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                            <span style={{ fontFamily: "'Syne',sans-serif", fontSize: 14, fontWeight: 700, color: '#fff' }}>{dayLabel}</span>
                            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)' }}>{exList.length} exercises</span>
                          </div>
                          <div style={{ display: 'grid', gap: 6, marginBottom: 16 }}>
                            {exList.map((item) => (
                              <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                                <span style={{ color: 'rgba(255,255,255,0.75)' }}>{item.exercise?.name || 'Exercise'}</span>
                                <span style={{ color: 'rgba(255,255,255,0.35)' }}>{item.target_sets}×{item.target_reps}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                        <button
                          onClick={() => handleStartDay(prog, dayLabel, exList)}
                          disabled={startingId === key}
                          style={{
                            width: '100%', padding: '10px', borderRadius: 9, border: 'none',
                            background: 'linear-gradient(135deg,#63ffb4,#63b4ff)',
                            fontFamily: "'Syne',sans-serif", fontSize: 12, fontWeight: 700,
                            color: '#080808', cursor: 'pointer', opacity: startingId === key ? 0.6 : 1
                          }}
                        >
                          {startingId === key ? 'Starting...' : `Start ${dayLabel} →`}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div style={{
          textAlign: 'center', padding: '56px 32px', marginBottom: 48,
          border: '1px dashed rgba(255,255,255,0.08)', borderRadius: 20
        }}>
          <h2 style={{ fontFamily: "'Syne',sans-serif", fontSize: 20, fontWeight: 700, color: '#fff', marginBottom: 8 }}>No programs yet</h2>
          <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.35)' }}>Create a custom split or pick a starter template below.</p>
        </div>
      )}

      {/* Starter Templates */}
      <div>
        <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.35)', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 16 }}>Starter Templates</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          {STARTER_TEMPLATES.map((tpl) => (
            <div key={tpl.name} style={{
              background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 16, padding: 24, display: 'flex', flexDirection: 'column', justifyContent: 'space-between'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <h3 style={{ fontFamily: "'Syne',sans-serif", fontSize: 17, fontWeight: 700, color: '#fff' }}>{tpl.name}</h3>
                  <span style={{ fontSize: 11, color: '#63b4ff', background: 'rgba(99,180,255,0.1)', padding: '2px 8px', borderRadius: 20 }}>
                    {tpl.days_per_week}d/wk
                  </span>
                </div>
                <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', lineHeight: 1.5, marginBottom: 20 }}>{tpl.description}</p>
              </div>
              <button
                onClick={() => useStarterTemplate(tpl)}
                disabled={saving}
                style={{
                  width: '100%', padding: '10px', borderRadius: 10,
                  background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
                  color: '#fff', fontSize: 13, fontWeight: 500, cursor: 'pointer'
                }}
              >
                {saving ? 'Saving...' : '+ Add to My Programs'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Create Program Modal */}
      {showModal && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(10px)',
          zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16
        }} onClick={() => setShowModal(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{
            background: '#111', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 20,
            padding: 28, width: '100%', maxWidth: 680, maxHeight: '90vh', overflowY: 'auto'
          }}>
            <h2 style={{ fontFamily: "'Syne',sans-serif", fontSize: 22, fontWeight: 800, color: '#fff', marginBottom: 20 }}>Create Program</h2>

            <div style={{ display: 'grid', gap: 12, marginBottom: 20 }}>
              <input placeholder="Program name (e.g. Upper / Lower)" value={name} onChange={(e) => setName(e.target.value)} />
              <input placeholder="Short description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.4)', marginBottom: 6 }}>DAYS PER WEEK</label>
                  <input type="number" min={1} max={7} value={daysPerWeek} onChange={(e) => setDaysPerWeek(parseInt(e.target.value) || 3)} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.4)', marginBottom: 6 }}>ADDING TO DAY</label>
                  <input placeholder="Day 1, Push, Upper..." value={activeDayLabel} onChange={(e) => setActiveDayLabel(e.target.value)} />
                </div>
              </div>
            </div>

            {/* Draft Exercises */}
            {draftExercises.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 8 }}>SELECTED EXERCISES ({draftExercises.length})</p>
                <div style={{ display: 'grid', gap: 8 }}>
                  {draftExercises.map((d, i) => (
                    <div key={i} style={{
                      display: 'grid', gridTemplateColumns: '1fr 80px 70px 70px auto', gap: 8, alignItems: 'center',
                      background: 'rgba(255,255,255,0.03)', padding: '8px 12px', borderRadius: 10
                    }}>
                      <span style={{ fontSize: 13, color: '#fff' }}>{d.exercise.name}</span>
                      <span style={{ fontSize: 11, color: '#63ffb4' }}>{d.day_label}</span>
                      <input
                        type="number"
                        min={1}
                        value={d.target_sets}
                        onChange={(e) => setDraftExercises((prev) => prev.map((item, idx) => idx === i ? { ...item, target_sets: parseInt(e.target.value) || 1 } : item))}
                        style={{ padding: '6px 8px', fontSize: 12 }}
                      />
                      <input
                        value={d.target_reps}
                        onChange={(e) => setDraftExercises((prev) => prev.map((item, idx) => idx === i ? { ...item, target_reps: e.target.value } : item))}
                        style={{ padding: '6px 8px', fontSize: 12 }}
                      />
                      <button onClick={() => removeDraftExercise(i)} style={{
                        background: 'none', border: 'none', color: '#ff6363', cursor: 'pointer', fontSize: 14
                      }}>✕</button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Exercise Picker */}
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 8 }}>ADD EXERCISES</p>
            <input placeholder="Search exercises..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 10 }} />
            <div style={{ maxHeight: 180, overflowY: 'auto', display: 'grid', gap: 4, marginBottom: 20 }}>
              {filteredExercises.slice(0, 20).map((ex) => (
                <button key={ex.id} onClick={() => addDraftExercise(ex)} style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '9px 12px', borderRadius: 8, border: 'none', textAlign: 'left',
                  background: 'rgba(255,255,255,0.03)', color: '#fff', cursor: 'pointer', fontSize: 13
                }}>
                  <span>{ex.name}</span>
                  <span style={{ fontSize: 11, color: 'rgba(99,255,180,0.7)' }}>{ex.muscle_group} +</span>
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
              <button onClick={() => setShowModal(false)} style={{
                background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 10, padding: '10px 18px', color: 'rgba(255,255,255,0.6)', fontSize: 13, cursor: 'pointer'
              }}>Cancel</button>
              <button onClick={createProgram} disabled={saving || !name.trim() || draftExercises.length === 0} style={{
                background: 'linear-gradient(135deg,#63ffb4,#63b4ff)', border: 'none',
                borderRadius: 10, padding: '10px 22px', fontFamily: "'Syne',sans-serif",
                fontSize: 13, fontWeight: 700, color: '#080808', cursor: 'pointer',
                opacity: saving || !name.trim() || draftExercises.length === 0 ? 0.5 : 1
              }}>{saving ? 'Saving...' : 'Save Program'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
